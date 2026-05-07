/// Main scanner UI: live camera preview + scan button + result overlay.
///
/// UX design principles for on-deck fishing:
///   * Large tap target for the scan button (works with wet gloves).
///   * High-contrast result banner visible in direct sunlight.
///   * Torch indicator visible even when the phone is held at arm's length.
///   * Result stays visible until the user dismisses or starts a new scan.
library;

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';

import 'measurement_controller.dart';

class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key});

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  late final Future<MeasurementController> _controllerFuture;

  @override
  void initState() {
    super.initState();
    _controllerFuture = MeasurementController.create();
  }

  @override
  void dispose() {
    _controllerFuture.then((c) => c.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: FutureBuilder<MeasurementController>(
        future: _controllerFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const _LoadingView();
          }
          if (snapshot.hasError) {
            return _ErrorView(message: snapshot.error.toString());
          }
          return _ScannerView(controller: snapshot.data!);
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Main scanner view – camera preview + controls
// ---------------------------------------------------------------------------

class _ScannerView extends StatelessWidget {
  const _ScannerView({required this.controller});

  final MeasurementController controller;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        return Stack(
          fit: StackFit.expand,
          children: [
            // Live camera preview
            _CameraPreviewWidget(cameraService: controller.camera),

            // Measurement guide overlay (crosshair + bounding hint)
            const _GuideOverlay(),

            // Torch indicator badge
            if (controller.camera.torchOn) const _TorchBadge(),

            // Result banner (visible after a successful scan)
            if (controller.state == ScanState.success &&
                controller.lastResult != null)
              _ResultBanner(result: controller.lastResult!),

            // Error banner
            if (controller.state == ScanState.failed)
              _ErrorBanner(message: controller.errorMessage ?? 'Scan failed'),

            // Scan button (bottom centre)
            Positioned(
              bottom: 48,
              left: 0,
              right: 0,
              child: Center(
                child: _ScanButton(
                  scanning: controller.state == ScanState.scanning,
                  onPressed: () => controller.measure(),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

// ---------------------------------------------------------------------------
// Camera preview
// ---------------------------------------------------------------------------

class _CameraPreviewWidget extends StatelessWidget {
  const _CameraPreviewWidget({required this.cameraService});

  final dynamic cameraService; // LobsterCameraService

  @override
  Widget build(BuildContext context) {
    final ctrl = cameraService.controller as CameraController?;
    if (ctrl == null || !ctrl.value.isInitialized) {
      return const ColoredBox(
        color: Colors.black,
        child: Center(
          child: CircularProgressIndicator(color: Colors.white),
        ),
      );
    }
    return CameraPreview(ctrl);
  }
}

// ---------------------------------------------------------------------------
// Guide overlay
// ---------------------------------------------------------------------------

class _GuideOverlay extends StatelessWidget {
  const _GuideOverlay();

  @override
  Widget build(BuildContext context) {
    return CustomPaint(
      painter: _GuidePainter(),
      child: const SizedBox.expand(),
    );
  }
}

class _GuidePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xCCFFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;

    // Rounded guide rectangle (60 % width, 30 % height, centred)
    final rect = Rect.fromCenter(
      center: Offset(size.width / 2, size.height * 0.45),
      width: size.width * 0.60,
      height: size.height * 0.30,
    );
    canvas.drawRRect(RRect.fromRectAndRadius(rect, const Radius.circular(12)), paint);

    // Corner tick marks for visual clarity
    final tickLen = 16.0;
    final corners = [
      rect.topLeft,
      rect.topRight,
      rect.bottomLeft,
      rect.bottomRight,
    ];
    final tickPaint = Paint()
      ..color = Colors.orangeAccent
      ..strokeWidth = 3.0
      ..style = PaintingStyle.stroke;

    for (final corner in corners) {
      final isRight = corner.dx > size.width / 2;
      final isBottom = corner.dy > size.height / 2;
      canvas.drawLine(
        corner,
        corner.translate(isRight ? -tickLen : tickLen, 0),
        tickPaint,
      );
      canvas.drawLine(
        corner,
        corner.translate(0, isBottom ? -tickLen : tickLen),
        tickPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

// ---------------------------------------------------------------------------
// Torch badge
// ---------------------------------------------------------------------------

class _TorchBadge extends StatelessWidget {
  const _TorchBadge();

  @override
  Widget build(BuildContext context) {
    return Positioned(
      top: MediaQuery.of(context).padding.top + 12,
      right: 16,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: Colors.amber.withAlpha(220),
          borderRadius: BorderRadius.circular(20),
        ),
        child: const Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.flashlight_on, color: Colors.white, size: 16),
            SizedBox(width: 4),
            Text(
              'TORCH ON',
              style: TextStyle(
                color: Colors.white,
                fontSize: 11,
                fontWeight: FontWeight.bold,
                letterSpacing: 0.5,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Scan button
// ---------------------------------------------------------------------------

class _ScanButton extends StatelessWidget {
  const _ScanButton({required this.scanning, required this.onPressed});

  final bool scanning;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: scanning ? null : onPressed,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: 88,
        height: 88,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: scanning ? Colors.grey.shade700 : Colors.orangeAccent,
          boxShadow: scanning
              ? null
              : [
                  BoxShadow(
                    color: Colors.orangeAccent.withAlpha(160),
                    blurRadius: 24,
                    spreadRadius: 4,
                  ),
                ],
        ),
        child: scanning
            ? const Center(
                child: SizedBox(
                  width: 32,
                  height: 32,
                  child: CircularProgressIndicator(
                    color: Colors.white,
                    strokeWidth: 3,
                  ),
                ),
              )
            : const Icon(
                Icons.center_focus_strong_rounded,
                color: Colors.white,
                size: 40,
              ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Result banner
// ---------------------------------------------------------------------------

class _ResultBanner extends StatelessWidget {
  const _ResultBanner({required this.result});

  final MeasurementResult result;

  @override
  Widget build(BuildContext context) {
    final isSoft = result.isSoftShell;
    final bannerColor = isSoft ? Colors.red.shade700 : Colors.green.shade600;
    final shellLabel = isSoft ? 'SOFT SHELL – RELEASE' : 'HARD SHELL';

    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: Material(
        color: bannerColor.withAlpha(230),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '${result.lengthMm.toStringAsFixed(1)} mm',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 42,
                    fontWeight: FontWeight.w900,
                    letterSpacing: -1,
                  ),
                ),
                Text(
                  shellLabel,
                  style: TextStyle(
                    color: Colors.white.withAlpha(220),
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 1.2,
                  ),
                ),
                if (result.torchWasUsed)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      'Torch assisted measurement',
                      style: TextStyle(
                        color: Colors.white.withAlpha(170),
                        fontSize: 11,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Error banner
// ---------------------------------------------------------------------------

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: Material(
        color: Colors.red.shade900.withAlpha(220),
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                const Icon(Icons.warning_amber, color: Colors.white),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    message,
                    style: const TextStyle(color: Colors.white, fontSize: 14),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Loading / error fallback views
// ---------------------------------------------------------------------------

class _LoadingView extends StatelessWidget {
  const _LoadingView();

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          CircularProgressIndicator(color: Colors.orangeAccent),
          SizedBox(height: 16),
          Text('Initialising camera…',
              style: TextStyle(color: Colors.white70, fontSize: 14)),
        ],
      ),
    );
  }
}

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          'Camera error: $message',
          style: const TextStyle(color: Colors.redAccent, fontSize: 14),
          textAlign: TextAlign.center,
        ),
      ),
    );
  }
}
