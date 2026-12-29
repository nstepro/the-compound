const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
require('dotenv').config();

const DEFAULT_JWT_SECRET = 'your-super-secret-jwt-key-change-this-in-production';
const DEFAULT_ADMIN_PASSWORD_HASH = '$2b$10$example.hash.replace.with.real.hash';
const DEFAULT_GUEST_PASSWORD_HASH = '$2b$10$example.guest.hash.replace.with.real.hash';

function validateProductionConfig() {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const errors = [];

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEFAULT_JWT_SECRET) {
    errors.push('JWT_SECRET must be set to a secure value in production');
  }
  if (!process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD_HASH === DEFAULT_ADMIN_PASSWORD_HASH) {
    errors.push('ADMIN_PASSWORD_HASH must be set in production');
  }
  if (!process.env.GUEST_PASSWORD_HASH || process.env.GUEST_PASSWORD_HASH === DEFAULT_GUEST_PASSWORD_HASH) {
    errors.push('GUEST_PASSWORD_HASH must be set in production');
  }

  if (errors.length > 0) {
    console.error('Production configuration error:');
    errors.forEach((message) => console.error(`  - ${message}`));
    process.exit(1);
  }
}

validateProductionConfig();

const app = express();
const PORT = process.env.PORT || 3000;

// Security configuration (defaults for local development only)
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH || DEFAULT_ADMIN_PASSWORD_HASH;
const GUEST_PASSWORD_HASH = process.env.GUEST_PASSWORD_HASH || DEFAULT_GUEST_PASSWORD_HASH;

// Middleware for JSON parsing
app.use(express.json());

// Serve static files from the dist directory
app.use(express.static(path.join(__dirname, 'dist')));

// Rate limiting configuration
const RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000; // Default: 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = parseInt(process.env.RATE_LIMIT_MAX_ATTEMPTS) || 5; // Default: 5 attempts
const RATE_LIMIT_WINDOW_MINUTES = Math.floor(RATE_LIMIT_WINDOW_MS / 60000); // Convert to minutes for message

const loginLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX_ATTEMPTS,
  message: {
    success: false,
    message: `Too many login attempts from this IP, please try again in ${RATE_LIMIT_WINDOW_MINUTES} minutes.`
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  // Skip rate limiting for successful requests
  skipSuccessfulRequests: true,
  // Custom key generator to handle both IP and user agent for better security
  keyGenerator: (req) => {
    return req.ip + ':' + (req.get('User-Agent') || '');
  }
});

const ADD_PLACE_RATE_LIMIT_WINDOW_MS = parseInt(process.env.ADD_PLACE_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const ADD_PLACE_RATE_LIMIT_MAX = parseInt(process.env.ADD_PLACE_RATE_LIMIT_MAX) || 10;
const ADD_PLACE_RATE_LIMIT_MINUTES = Math.floor(ADD_PLACE_RATE_LIMIT_WINDOW_MS / 60000);

const addPlaceLimiter = rateLimit({
  windowMs: ADD_PLACE_RATE_LIMIT_WINDOW_MS,
  max: ADD_PLACE_RATE_LIMIT_MAX,
  message: {
    success: false,
    message: `Too many add-place requests from this IP, please try again in ${ADD_PLACE_RATE_LIMIT_MINUTES} minutes.`,
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip + ':' + (req.get('User-Agent') || ''),
});

const ADMIN_WRITE_RATE_LIMIT_WINDOW_MS = parseInt(process.env.ADMIN_WRITE_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const ADMIN_WRITE_RATE_LIMIT_MAX = parseInt(process.env.ADMIN_WRITE_RATE_LIMIT_MAX) || 120;
const adminWriteLimiter = rateLimit({
  windowMs: ADMIN_WRITE_RATE_LIMIT_WINDOW_MS,
  max: ADMIN_WRITE_RATE_LIMIT_MAX,
  message: {
    success: false,
    message: 'Too many admin edit requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip + ':' + (req.get('User-Agent') || ''),
});

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image uploads are allowed'));
    }
  },
});

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
};

// Admin-only authentication middleware
const authenticateAdmin = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: 'Invalid or expired token' });
    }

    if (user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Admin access required' });
    }

    req.user = user;
    next();
  });
};

// Guest or admin authentication middleware
const authenticateGuestOrAdmin = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ success: false, message: 'Invalid or expired token' });
    }

    if (user.role !== 'admin' && user.role !== 'guest') {
      return res.status(403).json({ success: false, message: 'Guest or admin access required' });
    }

    req.user = user;
    next();
  });
};

// Authentication endpoint
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ success: false, message: 'Password is required' });
    }

    // Check both admin and guest passwords
    const isAdminValid = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
    const isGuestValid = await bcrypt.compare(password, GUEST_PASSWORD_HASH);

    let userRole = null;
    if (isAdminValid) {
      userRole = 'admin';
    } else if (isGuestValid) {
      userRole = 'guest';
    }

    if (!userRole) {
      return res.status(401).json({ success: false, message: 'Invalid password' });
    }

    // Generate JWT token with role
    const token = jwt.sign(
      { role: userRole, timestamp: Date.now() },
      JWT_SECRET,
      { expiresIn: '30d' } // Token expires in 1 hour
    );

    res.json({
      success: true,
      message: 'Login successful',
      token: token,
      role: userRole
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// Token verification endpoint
app.get('/api/auth/verify', authenticateToken, (req, res) => {
  // If we reach here, the token is valid (checked by middleware)
  res.json({
    success: true,
    valid: true,
    role: req.user.role,
    timestamp: req.user.timestamp,
    message: 'Token is valid'
  });
});

// Import the parser functions
const { runParse, runParseWithStreaming } = require('./src/parser/index');
const { googleCloudStorageService } = require('./src/parser/google-cloud-storage');
const { addPlaceService } = require('./src/parser/add-place-service');
const { placeEditService } = require('./src/parser/place-edit-service');
const { readStoredPhoto } = require('./src/parser/photo-service');

// API endpoint to serve compound places data from Google Cloud Storage
app.get('/api/compound-places', async (req, res) => {
  try {
    const config = require('./src/parser/config').config;

    if (config.googleCloudStorage.enabled) {
      // Fetch from Google Cloud Storage
      const placesData = await googleCloudStorageService.downloadFile();

      if (!placesData) {
        return res.status(404).json({
          success: false,
          message: 'Places data not found. Please run the parser first.'
        });
      }

      res.json(placesData);
    } else {
      // Fallback to local file system
      const outputPath = path.join(__dirname, 'public', 'compound-places.json');

      if (!fs.existsSync(outputPath)) {
        return res.status(404).json({
          success: false,
          message: 'Places data not found. Please run the parser first.'
        });
      }

      const placesData = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
      res.json(placesData);
    }
  } catch (error) {
    console.error('Error fetching compound places:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch places data',
      error: error.message
    });
  }
});

// API endpoint to serve processed halftone place photos (public, same visibility as compound-places)
app.get('/api/place-photos/:placeId', async (req, res) => {
  try {
    const photo = await readStoredPhoto(req.params.placeId);
    if (!photo) {
      return res.status(404).json({ success: false, message: 'Photo not found' });
    }

    const etag = `"${photo.etag}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, no-cache');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Type', photo.contentType || 'image/png');
    res.send(photo.buffer);
  } catch (error) {
    const status = error.statusCode || 500;
    if (status === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('Error reading place photo:', error);
    res.status(500).json({ success: false, message: 'Failed to load place photo' });
  }
});

// API endpoint to serve house mechanics markdown files (protected with guest/admin auth)
app.get('/api/house-mechanics/:house', authenticateGuestOrAdmin, async (req, res) => {
  try {
    const { house } = req.params;

    // Validate house parameter
    if (!['lofty', 'shady'].includes(house)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid house parameter. Must be "lofty" or "shady".'
      });
    }

    const config = require('./src/parser/config').config;
    const filename = `house-mechanics-${house}.md`;

    if (config.googleCloudStorage.enabled) {
      // Fetch from Google Cloud Storage
      const markdownContent = await googleCloudStorageService.downloadMarkdownFile(filename);

      if (!markdownContent) {
        return res.status(404).json({
          success: false,
          message: `House mechanics file for ${house} not found. Please ensure the file exists in Google Cloud Storage.`
        });
      }

      res.json({
        success: true,
        content: markdownContent,
        house: house,
        filename: filename
      });
    } else {
      // Fallback to local fixtures (not in public/ — avoids static exposure in dist/)
      const localPath = path.join(__dirname, 'fixtures', 'house-mechanics', filename);

      if (!fs.existsSync(localPath)) {
        return res.status(404).json({
          success: false,
          message: `House mechanics file for ${house} not found locally. Please ensure the file exists or enable Google Cloud Storage.`
        });
      }

      const markdownContent = fs.readFileSync(localPath, 'utf8');
      res.json({
        success: true,
        content: markdownContent,
        house: house,
        filename: filename
      });
    }
  } catch (error) {
    console.error('Error fetching house mechanics:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch house mechanics data',
      error: error.message
    });
  }
});

// Parser status tracking for polling approach
let parserStatus = {
  isRunning: false,
  currentStep: '',
  logs: [],
  result: null,
  error: null,
  startTime: null,
  lastUpdate: null
};

// Add status event to parser status
const addStatusEvent = (type, message, data = null) => {
  const event = {
    type,
    message,
    timestamp: new Date().toISOString(),
    data
  };

  parserStatus.logs.push(event);
  parserStatus.lastUpdate = new Date().toISOString();

  if (type === 'step') {
    parserStatus.currentStep = message;
  }

  // Keep only last 100 log entries to prevent memory issues
  if (parserStatus.logs.length > 100) {
    parserStatus.logs = parserStatus.logs.slice(-100);
  }

  console.log(`[PARSER-STATUS] ${type}: ${message}`);
};

// Polling-based parser endpoint
app.post('/api/admin/parse-polling', authenticateAdmin, async (req, res) => {
  if (parserStatus.isRunning) {
    return res.json({
      success: false,
      message: 'Parser is already running'
    });
  }

  const fullRefresh = req.body?.fullRefresh === true;

  // Reset status
  parserStatus = {
    isRunning: true,
    currentStep: 'Starting...',
    logs: [],
    result: null,
    error: null,
    fullRefresh,
    startTime: new Date().toISOString(),
    lastUpdate: new Date().toISOString()
  };

  // Start parser in background
  runParserAsync({ fullRefresh });

  res.json({
    success: true,
    message: 'Parser started successfully',
    data: {
      isRunning: true,
      startTime: parserStatus.startTime
    }
  });
});

// Get parser status for polling
app.get('/api/admin/parse-status', authenticateAdmin, (req, res) => {
  res.json({
    success: true,
    data: parserStatus
  });
});

// Stop parser (if possible)
app.post('/api/admin/parse-stop', authenticateAdmin, (req, res) => {
  if (!parserStatus.isRunning) {
    return res.json({
      success: false,
      message: 'Parser is not running'
    });
  }

  // Mark as stopped (the actual parser may continue but we'll ignore its updates)
  parserStatus.isRunning = false;
  parserStatus.currentStep = 'Stopped by user';
  addStatusEvent('info', 'Parser stopped by user');

  res.json({
    success: true,
    message: 'Parser stop requested'
  });
});

// Admin place list/read
app.get('/api/admin/places', authenticateAdmin, async (req, res) => {
  try {
    const result = await placeEditService.listPlaces();
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Admin list places error:', error);
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to load places',
    });
  }
});

// Admin place edit (field updates + lock/unlock)
app.patch('/api/admin/places/:id', authenticateAdmin, adminWriteLimiter, async (req, res) => {
  try {
    const result = await placeEditService.updatePlace(req.params.id, req.body || {});
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Admin update place error:', error);
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to update place',
    });
  }
});

// Admin photo upload/replace
app.post(
  '/api/admin/places/:id/photo',
  authenticateAdmin,
  adminWriteLimiter,
  (req, res, next) => {
    photoUpload.single('photo')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, message: err.message || 'Photo upload failed' });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ success: false, message: 'Photo file is required' });
      }
      const result = await placeEditService.uploadPhoto(
        req.params.id,
        req.file.buffer,
        req.body?.photoAlt
      );
      res.json({ success: true, ...result });
    } catch (error) {
      console.error('Admin photo upload error:', error);
      res.status(error.statusCode || 500).json({
        success: false,
        message: error.message || 'Failed to upload photo',
      });
    }
  }
);

// Admin photo remove
app.delete('/api/admin/places/:id/photo', authenticateAdmin, adminWriteLimiter, async (req, res) => {
  try {
    const result = await placeEditService.removePhoto(req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Admin photo remove error:', error);
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || 'Failed to remove photo',
    });
  }
});

// Quick-add place: preview resolution (no writes)
app.post('/api/admin/places/preview', authenticateAdmin, addPlaceLimiter, async (req, res) => {
  try {
    const { text, quote, selectedPlaceId } = req.body || {};
    const result = await addPlaceService.preview({ text, quote, selectedPlaceId });
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Add place preview error:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Preview failed',
    });
  }
});

// Quick-add place: commit to Google Doc + compound-places.json
app.post('/api/admin/places/commit', authenticateAdmin, addPlaceLimiter, async (req, res) => {
  try {
    const { proposedPlace, forceDuplicate } = req.body || {};
    const result = await addPlaceService.commit({
      proposedPlace,
      forceDuplicate: forceDuplicate === true,
    });
    console.log(`[ADD-PLACE] Committed place id=${result.place?.id} role=${req.user?.role}`);
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Add place commit error:', error);
    const status = error.statusCode || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Commit failed',
      code: error.code,
      existingPlace: error.existingPlace,
      docUpdated: error.docUpdated,
    });
  }
});

// Get Google Doc URL
app.get('/api/admin/google-doc-url', authenticateAdmin, (req, res) => {
  try {
    const config = require('./src/parser/config').config;
    const docId = config.google.docId;

    if (!docId) {
      return res.status(404).json({
        success: false,
        message: 'Google Doc ID not configured'
      });
    }

    const googleDocUrl = `https://docs.google.com/document/d/${docId}/edit`;

    res.json({
      success: true,
      url: googleDocUrl,
      docId: docId
    });
  } catch (error) {
    console.error('Error getting Google Doc URL:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get Google Doc URL',
      error: error.message
    });
  }
});

// Async parser function that updates status
async function runParserAsync(options = {}) {
  try {
    addStatusEvent('info', 'Starting parser...');
    if (options.fullRefresh) {
      addStatusEvent('info', 'Full refresh enabled — admin locks will be overwritten');
    }

    // Use the parser with status callback
    const result = await runParseWithStreaming(null, addStatusEvent, options);

    parserStatus.isRunning = false;
    parserStatus.result = result;
    parserStatus.currentStep = 'Completed';
    addStatusEvent('completed', 'Parser completed successfully', result);

    // Handle file copying for local development if needed
    const config = require('./src/parser/config').config;
    if (!config.googleCloudStorage.enabled) {
      const outputPath = path.join(__dirname, 'src', 'parser', 'output', 'compound-places.json');
      const publicPath = path.join(__dirname, 'public', 'compound-places.json');

      if (fs.existsSync(outputPath)) {
        try {
          fs.copyFileSync(outputPath, publicPath);
          console.log('Successfully copied output file to public directory');
        } catch (copyError) {
          console.error('Failed to copy file to public directory:', copyError);
        }
      }
    }

  } catch (error) {
    console.error('Async parser execution failed:', error);
    parserStatus.isRunning = false;
    parserStatus.error = error.message;
    parserStatus.currentStep = 'Error';
    addStatusEvent('error', `Parser failed: ${error.message}`);
  }
}

// Admin API endpoints (now protected)
app.post('/api/admin/parse', authenticateAdmin, async (req, res) => {
  try {
    console.log('Running parser...');
    const fullRefresh = req.body?.fullRefresh === true;

    // Use the parser directly instead of subprocess
    const result = await runParser({ fullRefresh });
    res.json(result);
  } catch (error) {
    console.error('Parser error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Parser failed'
    });
  }
});

app.get('/api/admin/download-output', authenticateAdmin, async (req, res) => {
  try {
    const config = require('./src/parser/config').config;

    if (config.googleCloudStorage.enabled) {
      // Download from Google Cloud Storage
      const placesData = await googleCloudStorageService.downloadFile();

      if (!placesData) {
        return res.status(404).json({
          success: false,
          message: 'Output file not found. Run the parser first.'
        });
      }

      // Send as JSON download
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename=compound-places.json');
      res.send(JSON.stringify(placesData, null, 2));
    } else {
      // Fallback to local file system
      const outputPath = path.join(__dirname, 'src', 'parser', 'output', 'compound-places.json');

      if (!fs.existsSync(outputPath)) {
        return res.status(404).json({
          success: false,
          message: 'Output file not found. Run the parser first.'
        });
      }

      res.download(outputPath, 'compound-places.json', (err) => {
        if (err) {
          console.error('Download error:', err);
          res.status(500).json({
            success: false,
            message: 'Failed to download file'
          });
        }
      });
    }
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to download file',
      error: error.message
    });
  }
});

// Function to run the parser directly
async function runParser(options = {}) {
  try {
    console.log('Starting parser...');

    // Use the imported runParse function - it handles all the logic now
    await runParse(null, options);

    console.log('Parser completed successfully');

    // Handle file copying for local development if needed
    const config = require('./src/parser/config').config;
    if (!config.googleCloudStorage.enabled) {
      const outputPath = path.join(__dirname, 'src', 'parser', 'output', 'compound-places.json');
      const publicPath = path.join(__dirname, 'public', 'compound-places.json');

      if (fs.existsSync(outputPath)) {
        try {
          fs.copyFileSync(outputPath, publicPath);
          console.log('Successfully copied output file to public directory');
        } catch (copyError) {
          console.error('Failed to copy file to public directory:', copyError);
          // Don't fail the entire operation for copy errors
        }
      }
    }

    // Read the result data for response
    let outputData;
    if (config.googleCloudStorage.enabled) {
      outputData = await googleCloudStorageService.downloadFile();
    } else {
      const outputPath = path.join(__dirname, 'src', 'parser', 'output', 'compound-places.json');
      if (fs.existsSync(outputPath)) {
        outputData = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
      }
    }

    if (!outputData) {
      throw new Error('Parser output not found after completion');
    }

    // Calculate type breakdown
    const places = outputData.places || [];
    const typeBreakdown = places.reduce((acc, place) => {
      acc[place.type] = (acc[place.type] || 0) + 1;
      return acc;
    }, {});

    return {
      success: true,
      message: 'Parser completed successfully',
      data: {
        totalPlaces: places.length,
        sourceDocTitle: outputData.metadata?.sourceDocTitle || 'Unknown',
        generatedAt: outputData.metadata?.generatedAt || new Date().toISOString(),
        typeBreakdown: typeBreakdown,
        categories: outputData.metadata?.categories || [],
        enrichmentStats: outputData.metadata?.enrichmentStats || {},
        houseMechanics: outputData.metadata?.houseMechanics || { processed: false }
      }
    };
  } catch (error) {
    console.error('Parser execution failed:', error);
    throw new Error(`Parser failed: ${error.message}`);
  }
}

// API endpoint to serve a month of tide predictions (public, no auth — matches /api/compound-places)
const tideSync = require('./src/tides/sync');
const tideTransform = require('./src/tides/transform');
const tideClock = require('./src/tides/clock');

app.get('/api/tides', async (req, res) => {
  try {
    const cache = await tideSync.getCache();
    const coverage = tideSync.ensureCoverage(cache);

    if (!cache) {
      return res.status(503).json({
        success: false,
        message: 'Tide data is being prepared. Try again in a moment.',
      });
    }

    const requestedMonth = req.query.month;
    if (requestedMonth && !/^\d{4}-\d{2}$/.test(requestedMonth)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid month parameter. Use YYYY-MM.',
      });
    }

    const today = tideClock.todayLocalDate();
    const monthKeyStr = requestedMonth || tideClock.monthKey(today);

    const firstMonth = tideClock.monthKey(cache.predictions[0].t.slice(0, 10));
    const lastMonth = tideClock.monthKey(cache.predictions[cache.predictions.length - 1].t.slice(0, 10));

    if (monthKeyStr < firstMonth || monthKeyStr > lastMonth) {
      return res.status(404).json({
        success: false,
        message: 'No tide data available for that month.',
        available: { first: firstMonth, last: lastMonth },
      });
    }

    const month = tideTransform.buildMonth(cache.predictions, monthKeyStr, cache.moonPhases, today);
    const nextTideEvents = tideTransform.nextTides(cache.predictions, tideClock.nowLocalStamp(), 2);
    const station = cache.metadata.station;

    res.json({
      success: true,
      month: monthKeyStr,
      monthLabel: month.monthLabel,
      available: { first: firstMonth, last: lastMonth },
      station: {
        id: station.id,
        name: station.name,
        correctionNote: `Corrected for ${station.name} and Surrounding Beaches`,
        correctionDetail: `${station.referenceStationName} reference · ${station.correction.timeOffsetMinutes} min · ×${station.correction.heightFactor}`,
        datum: cache.metadata.datum,
        units: 'ft',
      },
      today: { date: today, inRequestedMonth: today.startsWith(monthKeyStr) },
      nextTides: nextTideEvents,
      days: month.days,
      moonPhases: month.moonPhases,
      footnotes: month.footnotes,
      stale: !coverage.ok,
      generatedAt: cache.metadata.generatedAt,
    });
  } catch (error) {
    console.error('Error fetching tide data:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch tide data',
      error: error.message,
    });
  }
});

// Force a fresh tide sync from NOAA/USNO (admin-only), bypassing the coverage
// check — the same escape hatch as `npm run sync-tides:force`, for when the
// cache is stale, gapped, or has fallen back to the committed sample fixture.
app.post('/api/admin/tides/sync', authenticateAdmin, async (req, res) => {
  try {
    const result = await tideSync.syncTides({ force: true });
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Tide sync error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Tide sync failed',
    });
  }
});

// Handle client-side routing - serve index.html for all routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
