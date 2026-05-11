/// Haptic feedback service for lobster measurement events.
///
/// Fishermen often work with wet gloves and cannot look at the screen
/// while handling a lobster. Short, distinct vibration patterns let
/// them know the measurement is complete without glancing at the phone.
///
/// Pattern catalogue
/// -----------------
/// [measurementSuccess]  – two short taps: "done, it's legal size"
/// [softShellWarning]    – three quick taps: "release – soft shell"
/// [detectionFailed]     – one long pulse: "retry, couldn't read"
/// [lightingAlert]       – double-tap: "torch activated / dark scene"
library;

import 'dart:async';

import 'package:flutter/services.dart';

/// Wraps [HapticFeedback] with measurement-specific named patterns.
///
/// All methods are safe to call from any isolate; they forward to the
/// platform channel on the main thread via the default [MethodChannel].
class LobsterHapticService {
  const LobsterHapticService();

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /// Two short, crisp impacts – measurement complete and length is valid.
  ///
  /// Uses [HapticFeedback.mediumImpact] twice with a 120 ms gap so the
  /// fisherman can clearly feel two distinct taps through a wet glove.
  Future<void> measurementSuccess() async {
    await HapticFeedback.mediumImpact();
    await Future<void>.delayed(const Duration(milliseconds: 120));
    await HapticFeedback.mediumImpact();
  }

  /// Three rapid light taps – soft-shell lobster detected, advise release.
  Future<void> softShellWarning() async {
    for (var i = 0; i < 3; i++) {
      await HapticFeedback.lightImpact();
      if (i < 2) {
        await Future<void>.delayed(const Duration(milliseconds: 80));
      }
    }
  }

  /// One sustained heavy pulse – recognition failed, ask user to retry.
  Future<void> detectionFailed() async {
    await HapticFeedback.heavyImpact();
  }

  /// Double-tap – torch was activated because of low ambient light.
  Future<void> lightingAlert() async {
    await HapticFeedback.selectionClick();
    await Future<void>.delayed(const Duration(milliseconds: 90));
    await HapticFeedback.selectionClick();
  }
}
