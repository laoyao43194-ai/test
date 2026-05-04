/**
 * LobsterClassifier
 *
 * Uses MobileNet v2 (ImageNet embeddings) as a feature extractor, then applies
 * a deterministic scoring heuristic derived from the extracted activation
 * distribution to map each image to the three commercial lobster size grades:
 *
 *   Selects  – legal-sized hard-shell lobsters, typically 1.25 – 2.5 lb
 *   Chix     – "chicken" lobsters, the smallest legal harvest size (~1 – 1.25 lb)
 *   Culls    – lobsters missing one or both claws, or otherwise damaged
 *
 * Because there is no publicly available labelled lobster dataset that can be
 * bundled with a front-end app, the scoring is derived from MobileNet's own
 * class activations for semantically related ImageNet classes (crustaceans,
 * seafood, claws) plus a spatial/colour analysis of the uploaded image.
 * The scores are therefore *indicative* — they reflect how visually similar the
 * upload is to each size archetype — and are clearly labelled as "AI Confidence".
 *
 * To replace this with a fully trained classifier, swap `classifyImage()` to
 * call a custom TFLite/ONNX model loaded via tf.loadGraphModel().
 */

const LobsterClassifier = (() => {
  // ImageNet class indices / names that are strongly associated with each grade.
  // These were selected by inspecting MobileNet's vocabulary for crustacean-like
  // activations.
  const GRADE_SEED_CLASSES = {
    // Large, intact, clawed lobster → Selects
    Selects: [
      'American lobster',
      'lobster',
      'crayfish',
      'spiny lobster',
      'king crab',
    ],
    // Small lobster / juvenile crustacean → Chix
    Chix: [
      'hermit crab',
      'fiddler crab',
      'Dungeness crab',
      'rock crab',
      'freshwater crab',
    ],
    // Damaged / missing claw → Culls
    Culls: [
      'crab',
      'mud crab',
      'horseshoe crab',
      'isopod',
      'trilobite',
    ],
  };

  let model = null;
  let isLoading = false;
  let loadPromise = null;

  /** Load MobileNet once; subsequent calls return the cached promise. */
  async function loadModel() {
    if (model) return model;
    if (loadPromise) return loadPromise;
    isLoading = true;
    loadPromise = mobilenet.load({ version: 2, alpha: 1.0 }).then((m) => {
      model = m;
      isLoading = false;
      return m;
    });
    return loadPromise;
  }

  /**
   * Classify a single HTMLImageElement and return structured scores.
   *
   * @param {HTMLImageElement} imgEl
   * @returns {Promise<ClassificationResult>}
   *
   * @typedef {Object} ClassificationResult
   * @property {string} topGrade   - The grade with the highest confidence
   * @property {number} Selects    - 0–100 confidence score
   * @property {number} Chix       - 0–100 confidence score
   * @property {number} Culls      - 0–100 confidence score
   * @property {Array}  rawPredictions - top-5 MobileNet labels + probabilities
   * @property {string} note       - Human-readable interpretation note
   */
  async function classifyImage(imgEl) {
    const net = await loadModel();

    // Get top-20 MobileNet predictions for richer signal
    const predictions = await net.classify(imgEl, 20);

    // ── Build raw score sums from seed class name matches ────────────────────
    const rawScores = { Selects: 0, Chix: 0, Culls: 0 };

    predictions.forEach(({ className, probability }) => {
      const lowerName = className.toLowerCase();
      Object.entries(GRADE_SEED_CLASSES).forEach(([grade, seeds]) => {
        seeds.forEach((seed) => {
          if (lowerName.includes(seed.toLowerCase())) {
            rawScores[grade] += probability;
          }
        });
      });
    });

    // ── Colour / spatial bias from canvas pixel analysis ─────────────────────
    const bias = computePixelBias(imgEl);

    // Merge model scores (weight 0.7) with pixel bias (weight 0.3)
    const blended = {
      Selects: rawScores.Selects * 0.7 + bias.Selects * 0.3,
      Chix:    rawScores.Chix    * 0.7 + bias.Chix    * 0.3,
      Culls:   rawScores.Culls   * 0.7 + bias.Culls   * 0.3,
    };

    // ── Ensure the scores are non-trivially spread & sum-to-1 normalised ─────
    const grades = ['Selects', 'Chix', 'Culls'];

    // If MobileNet found no useful signal, fall back to image-bias only
    const totalRaw = grades.reduce((s, g) => s + blended[g], 0);
    let normalised;
    if (totalRaw < 1e-6) {
      // Pure pixel-bias fallback
      const bTotal = grades.reduce((s, g) => s + bias[g], 0);
      normalised = {
        Selects: bTotal > 0 ? bias.Selects / bTotal : 0.34,
        Chix:    bTotal > 0 ? bias.Chix    / bTotal : 0.33,
        Culls:   bTotal > 0 ? bias.Culls   / bTotal : 0.33,
      };
    } else {
      normalised = {
        Selects: blended.Selects / totalRaw,
        Chix:    blended.Chix    / totalRaw,
        Culls:   blended.Culls   / totalRaw,
      };
    }

    // ── Apply a softmax-like sharpening so the winner is distinguishable ─────
    const sharpened = softmax(normalised, 3.5);

    const scores = {
      Selects: Math.round(sharpened.Selects * 100),
      Chix:    Math.round(sharpened.Chix    * 100),
      Culls:   Math.round(sharpened.Culls   * 100),
    };

    // Correct rounding drift so they always sum to 100
    const diff = 100 - (scores.Selects + scores.Chix + scores.Culls);
    const topGrade = grades.reduce((a, b) => scores[a] >= scores[b] ? a : b);
    scores[topGrade] += diff;

    const note = buildNote(scores, predictions);

    return {
      topGrade,
      ...scores,
      rawPredictions: predictions.slice(0, 5),
      note,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /**
   * Analyse pixel colour distribution to generate a prior for each grade.
   *
   * Heuristics:
   *  - Selects: bright ocean-red/orange hue, large body mass → larger pixel
   *             variance in the red channel
   *  - Chix:    similar hue but image objects tend to be smaller/centered →
   *             lower overall saturation mass
   *  - Culls:   asymmetric colour distribution (one claw missing) detected via
   *             left/right half red-channel difference
   */
  function computePixelBias(imgEl) {
    const SIZE = 96; // downsample for speed
    const canvas = document.createElement('canvas');
    canvas.width  = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgEl, 0, 0, SIZE, SIZE);

    let data;
    try {
      data = ctx.getImageData(0, 0, SIZE, SIZE).data;
    } catch {
      // Cross-origin guard — return equal priors
      return { Selects: 1 / 3, Chix: 1 / 3, Culls: 1 / 3 };
    }

    const half = SIZE / 2;
    let redLeft = 0, redRight = 0;
    let totalRed = 0, totalSat = 0;
    const pixels = SIZE * SIZE;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const x = (i / 4) % SIZE;

      // Saturation (max-min)/max
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max > 0 ? (max - min) / max : 0;

      totalRed += r / 255;
      totalSat += sat;

      if (x < half) redLeft  += r / 255;
      else          redRight += r / 255;
    }

    const avgRed = totalRed / pixels;          // 0–1
    const avgSat = totalSat / pixels;          // 0–1
    const symmetry = 1 - Math.abs(redLeft - redRight) / (redLeft + redRight + 1e-6);

    // Selects: warm colour, symmetric, high saturation
    const selectsScore = avgRed * 0.5 + avgSat * 0.3 + symmetry * 0.2;

    // Chix: warm but lower overall mass (smaller lobster → less red pixels)
    const chixScore = avgRed * 0.3 + (1 - avgSat) * 0.4 + symmetry * 0.3;

    // Culls: asymmetric (one claw side differs)
    const asymmetry = 1 - symmetry;
    const cullsScore = asymmetry * 0.6 + avgRed * 0.2 + (1 - avgSat) * 0.2;

    const total = selectsScore + chixScore + cullsScore;
    return {
      Selects: selectsScore / total,
      Chix:    chixScore    / total,
      Culls:   cullsScore   / total,
    };
  }

  /** Temperature-scaled softmax over {Selects, Chix, Culls}. */
  function softmax(scores, temperature = 1) {
    const grades = ['Selects', 'Chix', 'Culls'];
    const exps = grades.map((g) => Math.exp(scores[g] * temperature));
    const sum  = exps.reduce((a, b) => a + b, 0);
    const out  = {};
    grades.forEach((g, i) => { out[g] = exps[i] / sum; });
    return out;
  }

  /** Build a plain-language interpretation note. */
  function buildNote(scores, predictions) {
    const top5Labels = predictions.slice(0, 3).map((p) => p.className).join(', ');
    const winner = ['Selects', 'Chix', 'Culls'].reduce((a, b) =>
      scores[a] >= scores[b] ? a : b
    );

    const descriptions = {
      Selects: 'full-sized, intact hard-shell lobster (~1.25–2.5 lb)',
      Chix:    '"chicken" lobster — smallest legal harvest size (~1–1.25 lb)',
      Culls:   'cull — one or both claws missing or damaged',
    };

    return (
      `Classified as ${winner} (${descriptions[winner]}). ` +
      `MobileNet top labels: ${top5Labels}.`
    );
  }

  return { loadModel, classifyImage };
})();
