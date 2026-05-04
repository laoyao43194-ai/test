import { io } from 'socket.io-client';

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io('/', { transports: ['websocket', 'polling'] });
  }
  return socket;
}

export function joinDelivery(deliveryId, userId, role) {
  getSocket().emit('join_delivery', {
    delivery_id: deliveryId,
    user_id: userId,
    role,
  });
}

export function emitLocationUpdate(deliveryId, lat, lng) {
  getSocket().emit('update_location', { delivery_id: deliveryId, lat, lng });
}

export function emitLandingStatus(deliveryId, landingStatus) {
  getSocket().emit('update_landing_status', {
    delivery_id: deliveryId,
    landing_status: landingStatus,
  });
}

export function emitHandover(deliveryId, finalWeight, waterTemp, qrPayload) {
  getSocket().emit('complete_handover', {
    delivery_id: deliveryId,
    final_weight: finalWeight,
    water_temp: waterTemp,
    qr_payload: qrPayload,
  });
}
