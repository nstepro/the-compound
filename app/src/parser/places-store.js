const fs = require('fs');
const path = require('path');
const { config } = require('./config');
const { googleCloudStorageService } = require('./google-cloud-storage');

const APP_ROOT = path.join(__dirname, '../..');
const OUTPUT_PATH = path.join(APP_ROOT, 'src', 'parser', 'output', 'compound-places.json');
const PUBLIC_PATH = path.join(APP_ROOT, 'public', 'compound-places.json');

async function loadPlacesDocument() {
  if (config.googleCloudStorage.enabled) {
    const data = await googleCloudStorageService.downloadFile();
    if (data) return data;
  }

  for (const filePath of [OUTPUT_PATH, PUBLIC_PATH]) {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  }

  return {
    metadata: {
      generatedAt: new Date().toISOString(),
      totalPlaces: 0,
      sourceDocId: config.google.docId,
      parserVersion: '1.0.0'
    },
    places: []
  };
}

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

async function savePlacesDocument(doc) {
  if (config.googleCloudStorage.enabled) {
    return googleCloudStorageService.uploadFile(doc);
  }

  const serialized = JSON.stringify(doc, null, 2);
  writeFileAtomic(OUTPUT_PATH, serialized);
  writeFileAtomic(PUBLIC_PATH, serialized);
  return { success: true, fileName: 'compound-places.json' };
}

module.exports = {
  loadPlacesDocument,
  savePlacesDocument,
  OUTPUT_PATH,
  PUBLIC_PATH
};
