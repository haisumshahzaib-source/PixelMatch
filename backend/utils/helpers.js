const mongoose = require('mongoose');
const PhotographerProfile = require('../models/PhotographerProfile');
const User = require('../models/User');

/**
 * Resolves a given ID (either User ID or PhotographerProfile ID) to the corresponding User ID.
 * Returns null if not found.
 */
async function resolvePhotographerUserId(id) {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    
    // First, try to find a PhotographerProfile with this ID
    const profile = await PhotographerProfile.findById(id);
    if (profile) {
        return profile.user.toString();
    }
    
    // If not a profile, check if it's a valid User
    const user = await User.findById(id);
    if (user) {
        return user._id.toString();
    }
    
    return null;
}

module.exports = {
    resolvePhotographerUserId
};
