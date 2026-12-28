// ============================================================
// PixelMatch - Audit Logger Helper (FR-13, FR-15)
// Append-only audit trail logging for all administrative actions
// ============================================================

const AuditLog = require("../models/AuditLog");

/**
 * Creates an immutable AuditLog record for an administrative action.
 *
 * @param {Object} params
 * @param {string} params.action - Descriptive action name (e.g., 'ADMIN_CREATE_USER', 'ADMIN_APPROVE_TESTIMONIAL')
 * @param {mongoose.Types.ObjectId|string} params.entityId - Primary ID of mutated record
 * @param {string} params.entityModel - Model name (e.g. 'User', 'Category', 'Booking', 'Complaint', 'Testimonial', 'Payment', 'PhotographerProfile')
 * @param {mongoose.Types.ObjectId|string} params.actorId - Admin user ID performing the mutation
 * @param {Object} [params.changes] - Old and/or new state values
 * @param {Object} [params.metadata] - Extra context (IP, route, headers)
 */
async function logAdminAction({ action, entityId, entityModel, actorId, changes = null, metadata = null }) {
  try {
    if (!action || !entityId || !entityModel || !actorId) {
      console.warn("AuditLog warning: Missing required fields for audit log:", { action, entityId, entityModel, actorId });
    }
    return await AuditLog.create({
      action,
      entityId,
      entityModel,
      actorId,
      changes,
      metadata,
    });
  } catch (error) {
    console.error("AuditLog error: Failed to record audit log entry:", error.message);
    return null;
  }
}

module.exports = {
  logAdminAction,
};
