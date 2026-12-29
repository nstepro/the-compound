import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { validateOutput, validatePlace, validatePlaceUpdate } from './schema.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe('validateOutput', () => {
  it('accepts the sample places fixture', () => {
    const fixturePath = path.join(__dirname, '../../fixtures/compound-places.sample.json')
    const data = JSON.parse(readFileSync(fixturePath, 'utf8'))

    const result = validateOutput(data)

    expect(result.metadata.totalPlaces).toBe(2)
    expect(result.places).toHaveLength(2)
    expect(result.places[0].name).toBe('Harbor Grill')
    expect(result.places[0].tagline).toBe('Seafood with a harbor view.')
    expect(result.places[0].quote).toBe('Ask for the window table.')
    expect(result.places[0].photo).toBeNull()
    expect(result.places[0].rawHours).toHaveLength(2)
  })

  it('accepts the new optional editorial and photo fields', () => {
    const parsed = validatePlace({
      id: 'x',
      name: 'Test Place',
      type: 'dining',
      description: 'search text',
      tagline: 'public line',
      quote: 'notebook aside',
      photo: '/api/place-photos/x',
      photoAlt: 'Test photo',
      rawHours: ['Monday: 9:00 AM – 5:00 PM'],
      lockedFields: ['tagline', 'photo'],
      category: 'Restaurants',
      origText: 'Test Place',
    })
    expect(parsed.tagline).toBe('public line')
    expect(parsed.quote).toBe('notebook aside')
    expect(parsed.photoAlt).toBe('Test photo')
    expect(parsed.lockedFields).toEqual(['tagline', 'photo'])
  })

  it('strips retired notes from parsed places', () => {
    const parsed = validatePlace({
      id: 'x',
      name: 'Test Place',
      type: 'dining',
      description: 'desc',
      notes: 'legacy note',
      category: 'Restaurants',
      origText: 'Test Place',
    })
    expect('notes' in parsed).toBe(false)
  })

  it('validates admin place updates', () => {
    const parsed = validatePlaceUpdate({
      updates: { tagline: 'New line', rating: 4.5, coordinates: { lat: 44, lng: -69 } },
      unlockFields: ['quote'],
    })
    expect(parsed.updates.tagline).toBe('New line')
    expect(parsed.unlockFields).toEqual(['quote'])
  })

  it('rejects unknown update fields and out-of-range values', () => {
    expect(() => validatePlaceUpdate({ updates: { bogus: 'x' } })).toThrow()
    expect(() => validatePlaceUpdate({ updates: { rating: 9 } })).toThrow()
    expect(() => validatePlaceUpdate({ updates: { type: 'invalid' } })).toThrow()
  })

  it('rejects invalid place data', () => {
    expect(() =>
      validateOutput({
        metadata: {
          generatedAt: 'not-a-datetime',
          totalPlaces: 0,
          sourceDocId: 'x',
          parserVersion: '1',
        },
        places: [],
      })
    ).toThrow()
  })
})
