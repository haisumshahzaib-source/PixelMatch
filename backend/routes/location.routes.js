const express = require('express');
const router = express.Router();
const { City, Country } = require('country-state-city');

// Precompute country map for extremely fast O(1) lookups
const countryMap = {};
Country.getAllCountries().forEach(c => {
    countryMap[c.isoCode] = c.name;
});

const allCities = City.getAllCities();

router.get('/search', (req, res) => {
    try {
        const { q } = req.query;
        if (!q || q.trim() === '') return res.json([]);
        
        const searchLower = q.toLowerCase();
        
        // Find top 15 matching cities accurately and locally (No API limit or CORS issues)
        const matches = [];
        for (let i = 0; i < allCities.length; i++) {
            const city = allCities[i];
            
            // Prioritize cities that exactly start with the search term
            if (city.name.toLowerCase().startsWith(searchLower) || city.name.toLowerCase().includes(searchLower)) {
                
                const countryName = countryMap[city.countryCode] || city.countryCode;
                matches.push({
                    display_name: `${city.name}, ${countryName}`
                });
                
                if (matches.length >= 15) break; // Hard limit for fast UI response
            }
        }
        
        // Sort: cities that *start* with the query come first
        matches.sort((a, b) => {
            const aStarts = a.display_name.toLowerCase().startsWith(searchLower);
            const bStarts = b.display_name.toLowerCase().startsWith(searchLower);
            if (aStarts && !bStarts) return -1;
            if (!aStarts && bStarts) return 1;
            return 0;
        });

        return res.json(matches);
    } catch (error) {
        console.error('Location Local Search Error:', error);
        return res.status(500).json({ message: error.message });
    }
});

// Reverse lookup: device coordinates -> nearest known city (offline, no API key).
// GET /locations/reverse?lat=33.68&lng=73.04
const toRad = (d) => (d * Math.PI) / 180;
const distanceKm = (lat1, lng1, lat2, lng2) => {
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(a));
};

router.get('/reverse', (req, res) => {
    try {
        const lat = parseFloat(req.query.lat);
        const lng = parseFloat(req.query.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            return res.status(400).json({ success: false, message: 'Valid lat and lng are required.' });
        }

        let best = null;
        let bestKm = Infinity;
        for (let i = 0; i < allCities.length; i++) {
            const city = allCities[i];
            const cLat = parseFloat(city.latitude);
            const cLng = parseFloat(city.longitude);
            // Cheap bounding-box skip before the exact distance
            if (Math.abs(cLat - lat) > 2 || Math.abs(cLng - lng) > 2) continue;
            const km = distanceKm(lat, lng, cLat, cLng);
            if (km < bestKm) { bestKm = km; best = city; }
        }

        if (!best) {
            return res.status(404).json({ success: false, message: 'No nearby city found.' });
        }

        return res.json({
            success: true,
            data: {
                city: best.name,
                countryCode: best.countryCode,
                country: countryMap[best.countryCode] || best.countryCode,
                distanceKm: Math.round(bestKm * 10) / 10,
                display_name: `${best.name}, ${best.countryCode}`,
            },
        });
    } catch (error) {
        console.error('Location Reverse Lookup Error:', error);
        return res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
