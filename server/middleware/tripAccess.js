import { getTripByCode } from '../services/trips.js';

export async function loadTripByCode(req, res, next) {
  try {
    const code = req.params?.code;
    const trip = await getTripByCode(code);

    if (!trip) {
      return res.status(404).json({
        error: 'Không tìm thấy cuộc vui với mã này.',
      });
    }

    const isOwner = Boolean(req.account && req.account.account_id === trip.index.owner_account_id);
    const sharePermission = trip.index.share_permission === 'edit' ? 'edit' : 'view';
    const canEdit = isOwner || sharePermission === 'edit';
    const role = isOwner ? 'owner' : canEdit ? 'editor' : 'viewer';

    req.trip = trip;
    req.tripAccess = {
      isOwner,
      sharePermission,
      canEdit,
      role,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireTripEdit(req, res, next) {
  if (!req.tripAccess?.canEdit) {
    return res.status(403).json({
      error: 'Cuộc vui này đang ở chế độ Chỉ xem. Bạn không có quyền chỉnh sửa.',
    });
  }
  return next();
}

export function requireTripOwner(req, res, next) {
  if (!req.tripAccess?.isOwner) {
    return res.status(403).json({
      error: 'Chỉ chủ cuộc vui mới có quyền thực hiện thao tác này.',
    });
  }
  return next();
}
