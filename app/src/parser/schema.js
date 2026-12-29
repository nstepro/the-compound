const { z } = require('zod');

const PriceRangeSchema = z.enum(['$', '$$', '$$$', '$$$$']).nullish();

// Individual place/activity schema
const PlaceSchema = z.object({
  id: z.string().describe('Unique identifier for the place'),
  name: z.string().describe('Name of the place or activity'),
  type: z.enum(['dining', 'restaurant', 'activity', 'accommodation', 'shopping', 'other']).describe('Category of the place'),
  description: z.string().nullish().describe('Search-only description of the place; not shown as card copy'),
  tagline: z.string().nullish().describe('Optional public editorial card line'),
  quote: z.string().nullish().describe('Optional internal/notebook aside, rendered as a quoted note'),
  url: z.string().url().nullish().describe('Website URL if available'),
  website: z.string().url().nullish().describe('Website URL if available'),
  address: z.string().nullish().describe('Physical address'),
  mapsLink: z.string().url().nullish().describe('Google Maps link'),
  phone: z.string().nullish().describe('Phone number'),
  priceRange: PriceRangeSchema.describe('Price range indicator'),
  rating: z.number().min(0).max(5).nullish().describe('Rating out of 5'),
  reviewCount: z.number().int().nonnegative().nullish().describe('Google review count'),
  hours: z.union([
    z.string(),
    z.array(z.string()),
    z.record(z.string(), z.string())
  ]).nullish().describe('Display/summarized operating hours'),
  rawHours: z.array(z.string()).nullish().describe('Raw weekday hours strings from Google Places'),
  tags: z.array(z.string()).optional().describe('Tags for categorization and search'),
  coordinates: z.object({
    lat: z.number(),
    lng: z.number()
  }).nullish().describe('GPS coordinates'),
  origText: z.string().describe('Original text from the document for this place'),
  category: z.string().describe('Document section/category where this place was found'),
  googlePlacesTypes: z.array(z.string()).optional().describe('Google Places API types for this place'),
  photo: z.string().nullish().describe('Served URL/path to the processed halftone print'),
  photoAlt: z.string().nullish().describe('Alt text for the processed photo'),
  lockedFields: z.array(z.string()).optional().describe('Admin-edited fields preserved on normal parser runs'),
  enrichmentStatus: z.object({
    enriched: z.boolean().default(false),
    enrichedAt: z.string().datetime().optional(),
    enrichmentVersion: z.string().optional(),
    source: z.string().optional(),
    place_id: z.string().optional(),
    confidence: z.string().optional(),
    reason: z.string().optional(),
    searchResultsCount: z.number().optional()
  }).optional().describe('Tracking information for enrichment status'),
  starred: z.boolean().optional().describe('Whether this place is marked as a favorite with a standalone star marker (⭐ emoji or standalone * asterisk, NOT markdown formatting) in the original document'),
  emoji: z.string().optional().describe('Suggested emoji that represents this place (e.g., 🏖️ for beach, 🍜 for Asian restaurant, 🍺 for brewery)')
});

const PlaceUpdateSchema = z.object({
  updates: z.object({
    name: z.string().min(1).optional(),
    category: z.string().min(1).optional(),
    type: PlaceSchema.shape.type.optional(),
    tagline: z.string().nullish(),
    quote: z.string().nullish(),
    description: z.string().nullish(),
    tags: z.array(z.string()).optional(),
    rating: z.number().min(0).max(5).nullish(),
    priceRange: PriceRangeSchema,
    address: z.string().nullish(),
    phone: z.string().nullish(),
    website: z.string().url().nullish(),
    mapsLink: z.string().url().nullish(),
    hours: z.union([
      z.string(),
      z.array(z.string()),
      z.record(z.string(), z.string())
    ]).nullish(),
    rawHours: z.array(z.string()).nullish(),
    starred: z.boolean().optional(),
    emoji: z.string().nullish(),
    coordinates: z.object({
      lat: z.number(),
      lng: z.number()
    }).nullish(),
    photo: z.string().nullish(),
    photoAlt: z.string().nullish()
  }).strict(),
  unlockFields: z.array(z.string()).optional()
});

// Complete output schema
const OutputSchema = z.object({
  metadata: z.object({
    generatedAt: z.string().datetime(),
    totalPlaces: z.number(),
    sourceDocId: z.string(),
    parserVersion: z.string(),
    sourceDocTitle: z.string().optional(),
    enrichmentVersion: z.string().optional(),
    summary: z.string().optional(),
    lastModified: z.string().optional(),
    categories: z.array(z.string()).optional(),
    enrichmentStats: z.object({
      totalPlaces: z.number(),
      enrichedPlaces: z.number(),
      skippedPlaces: z.number()
    }).optional(),
    houseMechanics: z.unknown().optional()
  }),
  places: z.array(PlaceSchema)
});

// Schema validation functions
const validatePlace = (data) => PlaceSchema.parse(data);
const validateOutput = (data) => OutputSchema.parse(data);
const validatePlaceUpdate = (data) => PlaceUpdateSchema.parse(data);

module.exports = {
  PlaceSchema,
  OutputSchema,
  PlaceUpdateSchema,
  validatePlace,
  validateOutput,
  validatePlaceUpdate
};
