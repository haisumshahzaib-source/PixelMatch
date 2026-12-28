// ============================================================
// PixelMatch - API Response Helper Utility
// Standardised JSON structure for API responses.
// ============================================================

class ApiResponse {
  /**
   * Success response format
   * @param {string} message - Human-readable success message
   * @param {object|array|null} data - Data payload
   * @param {number} statusCode - HTTP status code (default 200)
   */
  static success(message = "Success", data = null, statusCode = 200) {
    return {
      success: true,
      statusCode,
      message,
      data,
    };
  }

  /**
   * Error response format
   * @param {string} message - Human-readable error message
   * @param {number} statusCode - HTTP status code (default 500)
   * @param {object|array|null} errors - Detailed field errors or stack (dev)
   */
  static error(message = "An error occurred", statusCode = 500, errors = null) {
    return {
      success: false,
      statusCode,
      message,
      ...(errors && { errors }),
    };
  }

  /**
   * Paginated response format
   */
  static paginated(message = "Success", data = [], page = 1, limit = 10, total = 0, statusCode = 200) {
    return {
      success: true,
      statusCode,
      message,
      data,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total: Number(total),
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

module.exports = ApiResponse;
