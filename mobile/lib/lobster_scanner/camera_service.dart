/// Camera service: live preview, torch control, and frame streaming.
///
/// Uses the `camera` Flutter plugin.  Add to pubspec.yaml:
///
/// ```yaml
/// dependencies:
///   camera: ^0.10.6
/// ```
///
/// Android manifest additions required:
///   <uses-permission android:name="android.permission.CAMERA"/>
///   <uses-permission android:name="android.permission.FLASHLIGHT"/>
///
/// iOS Info.plist additions required:
///   NSCameraUsageDescription
library;

import 'dart:async';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';

/// Manages the camera lifecycle and exposes a stream of [CameraImage]
/// frames for the vision pipeline to consume.
class LobsterCameraService extends ChangeNotifier {
  LobsterCameraService._();

  // ---------------------------------------------------------------------------
  // Factory / initialisation
  // ---------------------------------------------------------------------------

  static Future<LobsterCameraService> create() async {
    final service = LobsterCameraService._();
    await service._init();
    return service;
  }

  // ---------------------------------------------------------------------------
  // Private state
  // ---------------------------------------------------------------------------

  CameraController? _controller;
  bool _torchOn = false;
  bool _isStreaming = false;

  final _frameController = StreamController<CameraImage>.broadcast();

  // ---------------------------------------------------------------------------
  // Public getters
  // ---------------------------------------------------------------------------

  /// The underlying [CameraController] for rendering a [CameraPreview] widget.
  CameraController? get controller => _controller;

  /// Whether the device torch (flashlight) is currently active.
  bool get torchOn => _torchOn;

  /// Whether the camera is currently streaming frames to [frameStream].
  bool get isStreaming => _isStreaming;

  /// Broadcast stream of raw [CameraImage] frames at the camera's native rate.
  ///
  /// The vision pipeline should throttle consumption as needed; do not
  /// process every frame at full camera resolution – decimate to 5–10 fps
  /// for the measurement loop.
  Stream<CameraImage> get frameStream => _frameController.stream;

  // ---------------------------------------------------------------------------
  // Torch control
  // ---------------------------------------------------------------------------

  /// Activate or deactivate the device torch.
  ///
  /// Called by the UI/measurement layer when [LightingStatus.torchRequired]
  /// is true.  On iOS the torch is tied to the capture session so this must
  /// be called after [_controller] is initialised.
  Future<void> setTorch({required bool enabled}) async {
    if (_controller == null || !_controller!.value.isInitialized) return;
    if (_torchOn == enabled) return;
    try {
      await _controller!.setFlashMode(
        enabled ? FlashMode.torch : FlashMode.off,
      );
      _torchOn = enabled;
      notifyListeners();
    } catch (e) {
      debugPrint('[LobsterCamera] Torch toggle failed: $e');
    }
  }

  // ---------------------------------------------------------------------------
  // Frame streaming
  // ---------------------------------------------------------------------------

  /// Begin delivering frames to [frameStream].
  Future<void> startStreaming() async {
    if (_controller == null ||
        !_controller!.value.isInitialized ||
        _isStreaming) {
      return;
    }
    await _controller!.startImageStream(_frameController.add);
    _isStreaming = true;
    notifyListeners();
  }

  /// Stop frame delivery and free the streaming buffer.
  Future<void> stopStreaming() async {
    if (!_isStreaming) return;
    await _controller!.stopImageStream();
    _isStreaming = false;
    notifyListeners();
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  Future<void> _init() async {
    final cameras = await availableCameras();
    if (cameras.isEmpty) return;

    // Prefer the back camera with the highest resolution.
    final back = cameras.firstWhere(
      (c) => c.lensDirection == CameraLensDirection.back,
      orElse: () => cameras.first,
    );

    _controller = CameraController(
      back,
      ResolutionPreset.high,
      enableAudio: false,
      // YUV420 is the most efficient format for native vision processing.
      imageFormatGroup: ImageFormatGroup.yuv420,
    );

    await _controller!.initialize();
    notifyListeners();
  }

  @override
  Future<void> dispose() async {
    await _frameController.close();
    await _controller?.dispose();
    super.dispose();
  }
}
