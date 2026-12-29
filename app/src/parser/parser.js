const fs = require('fs');
const path = require('path');
const { config } = require('./config');
const { logger } = require('./logger');
const { googleDocsService } = require('./google-docs');
const { openaiService } = require('./openai-service');
const { webEnrichmentService } = require('./web-enrichment-service');
const { validateOutput } = require('./schema');
const { googleCloudStorageService } = require('./google-cloud-storage');
const { houseMechanicsService } = require('./house-mechanics-service');
const { withStorageLock } = require('./storage-lock');

class Parser {
  constructor() {
    this.outputDir = config.output.dir;
    this.outputFilename = config.output.filename;
  }

  async ensureOutputDirectory() {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
      logger.info(`Created output directory: ${this.outputDir}`);
    }
  }

  generatePlaceId(name) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Replace multiple hyphens with single hyphen
      .replace(/^-|-$/g, ''); // Remove leading/trailing hyphens
  }

  async loadExistingPlaces() {
    try {
      if (config.googleCloudStorage.enabled) {
        // Load from Google Cloud Storage
        const existingContent = await googleCloudStorageService.downloadFile();
        
        if (!existingContent) {
          logger.info('No existing places file found in Google Cloud Storage');
          return [];
        }

        const existingPlaces = existingContent.places || [];
        logger.info(`Loaded ${existingPlaces.length} existing places from Google Cloud Storage`);
        return existingPlaces;
      } else {
        // Fallback to local file system
        const outputPath = path.join(this.outputDir, this.outputFilename);
        
        if (!fs.existsSync(outputPath)) {
          logger.info('No existing places file found');
          return [];
        }

        const existingContent = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
        const existingPlaces = existingContent.places || [];
        
        logger.info(`Loaded ${existingPlaces.length} existing places`);
        return existingPlaces;
      }
    } catch (error) {
      logger.warn('Failed to load existing places:', error);
      return [];
    }
  }

  async parseDocument(docId = null, streamCallback = null, options = {}) {
    return withStorageLock(() => this._parseDocument(docId, streamCallback, options));
  }

  async _parseDocument(docId = null, streamCallback = null, options = {}) {
    try {
      const documentId = docId || config.google.docId;
      const fullRefresh = options.fullRefresh === true || config.parsing.fullRefresh;
      
      const sendEvent = (type, message, data = null) => {
        if (streamCallback) {
          streamCallback(type, message, data);
        }
      };

      logger.info(`Starting parsing process for document: ${documentId}`);
      logger.info(`Configuration: fullRefresh=${fullRefresh}, skipEnrichmentIfExists=${config.parsing.skipEnrichmentIfExists}`);
      
      sendEvent('info', `Starting parser for document: ${documentId}`);
      if (fullRefresh) {
        sendEvent('info', 'Full refresh requested — admin locks will be overwritten');
      }
      
      // Step 1: Load existing places for enrichment optimization
      logger.info('Step 1: Loading existing places');
      sendEvent('step', 'Step 1: Loading existing places');
      const existingPlaces = await this.loadExistingPlaces();
      sendEvent('info', `Loaded ${existingPlaces.length} existing places`);
      
      // Step 2: Fetch document from Google Docs
      logger.info('Step 2: Fetching document from Google Docs');
      sendEvent('step', 'Step 2: Fetching document from Google Docs');
      const documentData = await googleDocsService.getDocumentAsMarkdown(documentId);
      
      logger.info(`Document fetched: "${documentData.title}"`);
      logger.info(`Document content length: ${documentData.content.length} characters`);
      logger.info(`Document sections: ${documentData.sections?.length || 0}`);
      
      sendEvent('info', `Document fetched: "${documentData.title}"`);
      sendEvent('info', `Document content length: ${documentData.content.length} characters`);
      
      if (!documentData.content || documentData.content.trim().length === 0) {
        throw new Error('Document content is empty');
      }

      // Step 2.5: Process House Mechanics section
      logger.info('Step 2.5: Processing House Mechanics section');
      sendEvent('step', 'Step 2.5: Processing House Mechanics section');
      let houseMechanicsResults = null;
      try {
        const houseMechanicsData = await houseMechanicsService.processHouseMechanics(documentData.content);
        
        if (Object.keys(houseMechanicsData).length > 0) {
          // Upload house mechanics files to Google Cloud Storage
          houseMechanicsResults = await googleCloudStorageService.uploadHouseMechanicsFiles(houseMechanicsData);
          logger.info(`House mechanics files processed and uploaded: ${Object.keys(houseMechanicsResults).join(', ')}`);
          sendEvent('info', `House mechanics files processed and uploaded: ${Object.keys(houseMechanicsResults).join(', ')}`);
        } else {
          logger.info('No house mechanics data found in document');
          sendEvent('info', 'No house mechanics data found in document');
        }
      } catch (houseMechanicsError) {
        logger.warn('Failed to process house mechanics:', houseMechanicsError);
        sendEvent('warning', `Failed to process house mechanics: ${houseMechanicsError.message}`);
        // Continue with normal parsing even if house mechanics fails
      }

      // Step 3: Parse with OpenAI (Phase 1 of optimized flow)
      // LLM extracts ONLY what it can reliably determine from text:
      // - Place names, descriptions, taglines, quotes
      // - Categories from document headers
      // - Original text preservation
      logger.info('Step 3: Parsing document with OpenAI (extracting context from text)');
      sendEvent('step', 'Step 3: Parsing document with OpenAI');
      const parsedData = await openaiService.parseDocument(documentData.content, documentData.sections);
      
      if (!parsedData.places || parsedData.places.length === 0) {
        throw new Error('No places found in document');
      }

      sendEvent('info', `Found ${parsedData.places.length} places in document`);

      // Step 4: Generate unique IDs for places
      logger.info('Step 4: Generating unique IDs for places');
      sendEvent('step', 'Step 4: Generating unique IDs for places');
      const placesWithIds = parsedData.places.map(place => ({
        ...place,
        id: place.id || this.generatePlaceId(place.name)
      }));
      sendEvent('info', `Generated IDs for ${placesWithIds.length} places`);

      // Step 5: Enrich with Google Places API data and generate tags (Phases 2-3 of optimized flow)
      // Phase 2: Google Places API provides accurate business data:
      // - Address, phone, website, rating, review count, price level, hours, coordinates, photos
      // Phase 3: Tag generation using original text + Google Places API types
      logger.info('Step 5: Enriching place data with Google Places API and generating comprehensive tags');
      sendEvent('step', 'Step 5: Enriching places with Google Places API');
      
      let enrichedPlaces;
      try {
        enrichedPlaces = await webEnrichmentService.enrichPlaces(placesWithIds, existingPlaces, { fullRefresh });
        const enrichedCount = enrichedPlaces.filter(p => p.enrichmentStatus?.enriched).length;
        sendEvent('info', `Enriched ${enrichedCount} places with Google Places API data`);
      } catch (enrichError) {
        logger.warn('Google Places API enrichment failed, using original data:', enrichError);
        sendEvent('warning', `Google Places API enrichment failed: ${enrichError.message}`);
        enrichedPlaces = placesWithIds.map(place => ({
          ...place,
          enrichmentStatus: {
            enriched: false,
            enrichedAt: new Date().toISOString(),
            enrichmentVersion: config.parsing.enrichmentVersion,
            reason: `Google Places API enrichment failed: ${enrichError.message}`
          }
        }));
      }

      // Step 6: Generate summary
      logger.info('Step 6: Generating summary');
      sendEvent('step', 'Step 6: Generating summary');
      let summary;
      try {
        summary = await openaiService.generateSummary(enrichedPlaces);
        sendEvent('info', 'Summary generated successfully');
      } catch (summaryError) {
        logger.warn('Summary generation failed:', summaryError);
        sendEvent('warning', `Summary generation failed: ${summaryError.message}`);
        summary = `Vacation compound guide with ${enrichedPlaces.length} places`;
      }

      // Step 7: Build final output (Phase 4 of optimized flow)
      // Combines LLM-extracted context + Google Places API business data + comprehensive tags
      logger.info('Step 7: Building final output (merging context + business data + tags)');
      sendEvent('step', 'Step 7: Building final output');
      const finalOutput = {
        metadata: {
          generatedAt: new Date().toISOString(),
          totalPlaces: enrichedPlaces.length,
          sourceDocId: documentId,
          sourceDocTitle: documentData.title,
          parserVersion: '1.0.0',
          enrichmentVersion: config.parsing.enrichmentVersion,
          summary: summary,
          lastModified: documentData.lastModified,
          categories: [...new Set(enrichedPlaces.map(p => p.category).filter(Boolean))],
          enrichmentStats: {
            totalPlaces: enrichedPlaces.length,
            enrichedPlaces: enrichedPlaces.filter(p => p.enrichmentStatus?.enriched).length,
            skippedPlaces: enrichedPlaces.filter(p => p.enrichmentStatus?.enriched === false).length
          },
          houseMechanics: houseMechanicsResults ? {
            processed: true,
            files: houseMechanicsResults,
            processedAt: new Date().toISOString(),
            storage: 'google-cloud-storage'
          } : {
            processed: false,
            reason: 'No house mechanics section found or processing failed'
          }
        },
        places: enrichedPlaces
      };

      // Step 8: Validate output
      logger.info('Step 8: Validating output');
      sendEvent('step', 'Step 8: Validating output');
      try {
        validateOutput(finalOutput);
        logger.info('Output validation successful');
        sendEvent('info', 'Output validation successful');
      } catch (validationError) {
        logger.warn('Output validation failed:', validationError);
        sendEvent('warning', `Output validation failed: ${validationError.message}`);
        // Continue with output but log the validation issue
      }

      // Step 9: Save to file
      logger.info('Step 9: Saving to file');
      sendEvent('step', 'Step 9: Saving output');
      await this.saveOutput(finalOutput);
      sendEvent('info', 'Output saved successfully');
      
      logger.info(`Parsing completed successfully! Generated ${finalOutput.places.length} places`);
      logger.info(`Categories found: ${finalOutput.metadata.categories.join(', ')}`);
      logger.info(`Enrichment stats: ${finalOutput.metadata.enrichmentStats.enrichedPlaces} enriched, ${finalOutput.metadata.enrichmentStats.skippedPlaces} skipped`);
      
      if (houseMechanicsResults) {
        const processedHouses = Object.keys(houseMechanicsResults).filter(house => houseMechanicsResults[house].success);
        logger.info(`House mechanics processed and uploaded to Google Cloud Storage: ${processedHouses.join(', ')}`);
      }

      // Send final completion events
      sendEvent('info', `🎉 Parsing completed successfully! Generated ${finalOutput.places.length} places`);
      sendEvent('info', `📊 Categories: ${finalOutput.metadata.categories.join(', ')}`);
      sendEvent('info', `📈 Enrichment stats: ${finalOutput.metadata.enrichmentStats.enrichedPlaces} enriched, ${finalOutput.metadata.enrichmentStats.skippedPlaces} skipped`);
      
      if (houseMechanicsResults) {
        const processedHouses = Object.keys(houseMechanicsResults).filter(house => houseMechanicsResults[house].success);
        sendEvent('info', `🏠 House mechanics processed: ${processedHouses.join(', ')}`);
      }
      
      return finalOutput;

    } catch (error) {
      logger.error('Parsing failed:', error);
      if (streamCallback) {
        streamCallback('error', `Parsing failed: ${error.message}`);
      }
      throw error;
    }
  }

  async saveOutput(output) {
    try {
      if (config.googleCloudStorage.enabled) {
        // Save to Google Cloud Storage
        try {
          // Check if file exists and create backup
          const existingFile = await googleCloudStorageService.downloadFile();
          if (existingFile) {
            await googleCloudStorageService.createBackup(existingFile);
          }

          // Save the new output
          const result = await googleCloudStorageService.uploadFile(output);
          logger.info(`Output saved to Google Cloud Storage: ${result.fileName}`);
          
          // Also save a timestamped version
          const timestampedFileName = `${path.basename(config.googleCloudStorage.fileName, '.json')}-${Date.now()}.json`;
          await googleCloudStorageService.uploadFile(output, timestampedFileName);
          logger.info(`Timestamped version saved to Google Cloud Storage: ${timestampedFileName}`);

          return result.url;
        } catch (gcsError) {
          logger.error('Failed to save to Google Cloud Storage:', gcsError);
          throw gcsError;
        }
      } else {
        // Fallback to local file system
        await this.ensureOutputDirectory();
        
        const outputPath = path.join(this.outputDir, this.outputFilename);
        
        // Create a backup if file already exists
        if (fs.existsSync(outputPath)) {
          const backupPath = path.join(
            this.outputDir,
            `${path.basename(this.outputFilename, '.json')}-backup-${Date.now()}.json`
          );
          fs.copyFileSync(outputPath, backupPath);
          logger.info(`Created backup: ${backupPath}`);
        }

        // Save the new output
        fs.writeFileSync(outputPath, JSON.stringify(output, null, 2), 'utf8');
        logger.info(`Output saved to: ${outputPath}`);
        
        // Also save a timestamped version
        const timestampedPath = path.join(
          this.outputDir,
          `${path.basename(this.outputFilename, '.json')}-${Date.now()}.json`
        );
        fs.writeFileSync(timestampedPath, JSON.stringify(output, null, 2), 'utf8');
        logger.info(`Timestamped version saved to: ${timestampedPath}`);

        return outputPath;
      }
    } catch (error) {
      logger.error('Failed to save output:', error);
      throw new Error(`Failed to save output: ${error.message}`);
    }
  }

  async getParsingStats() {
    try {
      if (config.googleCloudStorage.enabled) {
        // Get stats from Google Cloud Storage
        const content = await googleCloudStorageService.downloadFile();
        
        if (!content) {
          return {
            exists: false,
            lastParsed: null,
            totalPlaces: 0
          };
        }

        const metadata = await googleCloudStorageService.getFileMetadata();
        
        return {
          exists: true,
          lastParsed: content.metadata?.generatedAt || metadata?.updated || null,
          totalPlaces: content.places?.length || 0,
          sourceDocId: content.metadata?.sourceDocId,
          sourceDocTitle: content.metadata?.sourceDocTitle,
          categories: content.metadata?.categories || [],
          enrichmentStats: content.metadata?.enrichmentStats || {},
          houseMechanics: content.metadata?.houseMechanics || { processed: false }
        };
      } else {
        // Fallback to local file system
        const outputPath = path.join(this.outputDir, this.outputFilename);
        
        if (!fs.existsSync(outputPath)) {
          return {
            exists: false,
            lastParsed: null,
            totalPlaces: 0
          };
        }

        const stats = fs.statSync(outputPath);
        const content = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
        
        return {
          exists: true,
          lastParsed: content.metadata?.generatedAt || stats.mtime.toISOString(),
          totalPlaces: content.places?.length || 0,
          sourceDocId: content.metadata?.sourceDocId,
          sourceDocTitle: content.metadata?.sourceDocTitle,
          categories: content.metadata?.categories || [],
          enrichmentStats: content.metadata?.enrichmentStats || {},
          houseMechanics: content.metadata?.houseMechanics || { processed: false }
        };
      }
    } catch (error) {
      logger.error('Failed to get parsing stats:', error);
      return {
        exists: false,
        lastParsed: null,
        totalPlaces: 0,
        error: error.message
      };
    }
  }
}

const parser = new Parser();

module.exports = { parser };
