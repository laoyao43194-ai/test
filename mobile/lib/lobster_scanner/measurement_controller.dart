/// Measurement controller: orchestrates the vision pipeline, torch, and
/// haptic feedback for the lobster scanning flow.
///
/// Architecture
/// ------------
///   [ScannerScreen]
///       │
///       └── MeasurementController
///               ├── LobsterCameraService   (camera + torch)
///               ├── LobsterHapticService   (vibration patterns)
///               └── Python vision bridge   (via FFI / HTTP / method channel)
///
/// The actual computer-vision computation (robust_measurement) runs in the
/// Python layer (see lobster_vision/measurement.py).  The Dart layer calls
/// it via a [MethodChannel] named 'lobster_vision/measure'.  When running
/// pure-Dart unit tests the channel can be mocked.
library;

import 'dart:async';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'camera_service.dart';
import 'haptic_service.dart';

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

/// Shell classification returned by the Python vision layer.
enum ShellType { hard, soft, unknown }

/// Result of a single measurement cycle.
class MeasurementResult {
  const MeasurementResult({
    required this.lengthMm,
    required this.shellType,
    required this.shellConfidence,
    required this.frameCount,
    required this.torchWasUsed,
  });

  final double lengthMm;
  final ShellType shellType;
  final double shellConfidence;
  final int frameCount;
  final bool torchWasUsed;

  bool get isSoftShell => shellType == ShellType.soft;

  @override
  String toString() =>
      'MeasurementResult(length=${lengthMm.toStringAsFixed(1)} mm, '
      'shell=$shellType, frames=$frameCount, torch=$torchWasUsed)';
}

// ---------------------------------------------------------------------------
// State enum
// ---------------------------------------------------------------------------

enum ScanState { idle, scanning, success, failed }

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

/// Coordinates a complete measurement cycle.
///
/// Usage:
/// ```dart
/// final controller = await MeasurementController.create();
/// controller.addListener(() { setState(() {}); });
/// await controller.measure();
/// ```
class MeasurementController extends ChangeNotifier {
  MeasurementController._({
    required LobsterCameraService camera,
    required LobsterHapticService haptics,
  })  : _camera = camera,
        _haptics = haptics;

  static Future<MeasurementController> create() async {
    final camera = await LobsterCameraService.create();
    const haptics = LobsterHapticService();
    return MeasurementController._(camera: camera, haptics: haptics);
  }

  // ---------------------------------------------------------------------------
  // Dependencies
  // ---------------------------------------------------------------------------

  final LobsterCameraService _camera;
  final LobsterHapticService _haptics;

  static const _visionChannel = MethodChannel('lobster_vision/measure');

  // ---------------------------------------------------------------------------
  // Observable state
  // ---------------------------------------------------------------------------

  ScanState _state = ScanState.idle;
  MeasurementResult? _lastResult;
  String? _errorMessage;

  ScanState get state => _state;
  MeasurementResult? get lastResult => _lastResult;
  String? get errorMessage => _errorMessage;
  LobsterCameraService get camera => _camera;

  // ---------------------------------------------------------------------------
  // Measure
  // ---------------------------------------------------------------------------

  /// Run one full measurement cycle (collect 5 frames → median → classify).
  ///
  /// 1. Starts camera frame streaming.
  /// 2. Collects [frameCount] raw frames and forwards them to Python via
  ///    the 'lobster_vision/measure' method channel.
  /// 3. Toggles the torch based on the lighting signal returned by Python.
  /// 4. On success: fires [LobsterHapticService.measurementSuccess] or
  ///    [LobsterHapticService.softShellWarning].
  /// 5. On failure: fires [LobsterHapticService.detectionFailed].
  Future<void> measure({int frameCount = 5}) async {
    if (_state == ScanState.scanning) return;

    _setState(ScanState.scanning);
    _errorMessage = null;

    try {
      await _camera.startStreaming();

      // Collect raw frames.
      final frames = await _collectFrames(frameCount);

      // Forward to Python vision pipeline via method channel.
      final raw = await _visionChannel.invokeMapMethod<String, dynamic>(
        'robustMeasurement',
        {'frames': frames, 'frameCount': frameCount},
      );

      if (raw == null) throw StateError('Vision bridge returned null.');

      final torchRequired = raw['torch_required'] as bool? ?? false;

      // Honour the lighting signal before completing.
      if (torchRequired != _camera.torchOn) {
        await _camera.setTorch(enabled: torchRequired);
        if (torchRequired) await _haptics.lightingAlert();
      }

      final result = MeasurementResult(
        lengthMm: (raw['length_mm'] as num).toDouble(),
        shellType: _parseShellType(raw['shell_type'] as String?),
        shellConfidence: (raw['shell_confidence'] as num? ?? 0).toDouble(),
        frameCount: raw['frame_count'] as int? ?? frameCount,
        torchWasUsed: torchRequired,
      );

      _lastResult = result;
      _setState(ScanState.success);

      // --- Haptic feedback on success ---
      if (result.isSoftShell) {
        await _haptics.softShellWarning();
      } else {
        await _haptics.measurementSuccess();
      }
    } on PlatformException catch (e) {
      _errorMessage = e.message ?? 'Vision pipeline error.';
      _setState(ScanState.failed);
      await _haptics.detectionFailed();
    } catch (e) {
      _errorMessage = e.toString();
      _setState(ScanState.failed);
      await _haptics.detectionFailed();
    } finally {
      await _camera.stopStreaming();
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  void _setState(ScanState s) {
    _state = s;
    notifyListeners();
  }

  /// Collect [count] frames from [_camera.frameStream] as raw byte lists.
  Future<List<Uint8List>> _collectFrames(int count) async {
    final frames = <Uint8List>[];
    await for (final image in _camera.frameStream.take(count)) {
      // Flatten YUV420 planes into a single byte buffer.
      final bytes = _flattenYuv(image);
      frames.add(bytes);
    }
    return frames;
  }

  /// Flatten a YUV420 [CameraImage] into a single [Uint8List] for transfer.
  static Uint8List _flattenYuv(CameraImage image) {
    final totalBytes =
        image.planes.fold<int>(0, (sum, p) => sum + p.bytes.length);
    final buffer = Uint8List(totalBytes);
    var offset = 0;
    for (final plane in image.planes) {
      buffer.setRange(offset, offset + plane.bytes.length, plane.bytes);
      offset += plane.bytes.length;
    }
    return buffer;
  }

  static ShellType _parseShellType(String? raw) {
    return switch (raw) {
      'soft' => ShellType.soft,
      'hard' => ShellType.hard,
      _ => ShellType.unknown,
    };
  }

  @override
  Future<void> dispose() async {
    await _camera.dispose();
    super.dispose();
  }
}
