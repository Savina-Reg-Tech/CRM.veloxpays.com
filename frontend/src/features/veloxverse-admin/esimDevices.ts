import type { EsimDeviceGuide, EsimDeviceGuideInput } from './types'

/** What the form holds: lists are edited as one line each. */
export interface GuideDraft {
  brand: string
  sortOrder: string
  stepsText: string
  modelsText: string
  isActive: boolean
}

export const toLines = (text: string) => [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))]

/** VeloxVerse's internal name for a brand: "Google Pixel" → "google-pixel". */
export function brandSlug(brand: string): string {
  return brand
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function draftFromGuide(guide: EsimDeviceGuide | null, guides: EsimDeviceGuide[]): GuideDraft {
  if (!guide) {
    return { brand: '', sortOrder: String(Math.max(0, ...guides.map((g) => g.sortOrder)) + 1), stepsText: '', modelsText: '', isActive: true }
  }
  return {
    brand: guide.brand,
    sortOrder: String(guide.sortOrder),
    // Steps switched off in VeloxVerse aren't shown to customers, but are kept: don't lose them silently.
    stepsText: guide.steps.join('\n'),
    modelsText: guide.supportedModels.join('\n'),
    isActive: guide.isActive,
  }
}

export type GuideErrors = Partial<Record<'brand' | 'sortOrder' | 'steps' | 'models', string>>

export function guideErrors(draft: GuideDraft, guide: EsimDeviceGuide | null, guides: EsimDeviceGuide[]): GuideErrors {
  const errors: GuideErrors = {}
  const brand = draft.brand.trim()
  const others = guides.filter((g) => g.id !== guide?.id)
  if (!brand) errors.brand = 'Enter the brand name.'
  else if (brand.length > 80) errors.brand = 'Keep the brand name under 80 characters.'
  else if (!guide && !brandSlug(brand)) errors.brand = 'Use at least one English letter or number.'
  else if (others.some((g) => g.brand.toLowerCase() === brand.toLowerCase() || (!guide && g.slug === brandSlug(brand)))) errors.brand = 'This brand is already in the list.'
  if (!/^\d{1,4}$/.test(draft.sortOrder.trim())) errors.sortOrder = 'Enter a whole number from 0 to 9999.'
  const listError = (text: string) => {
    const lines = toLines(text)
    if (lines.length > 100) return 'Use 100 lines or fewer.'
    return lines.some((l) => l.length > 200) ? 'Keep each line under 200 characters.' : undefined
  }
  const steps = listError(draft.stepsText)
  const models = toLines(draft.modelsText).length ? listError(draft.modelsText) : 'Add at least one supported device.'
  if (steps) errors.steps = steps
  if (models) errors.models = models
  return errors
}

/** The slug is set once, from the first name: renaming a brand never changes it. */
export function guideInput(draft: GuideDraft, guide: EsimDeviceGuide | null): EsimDeviceGuideInput {
  const steps = toLines(draft.stepsText)
  return {
    brand: draft.brand.trim(),
    slug: guide?.slug ?? brandSlug(draft.brand),
    sortOrder: Number(draft.sortOrder),
    hasSteps: steps.length > 0,
    steps,
    supportedModels: toLines(draft.modelsText),
    isActive: draft.isActive,
  }
}

/** Brands matching a search by brand or device name. */
export function searchGuides(guides: EsimDeviceGuide[], q: string): EsimDeviceGuide[] {
  const s = q.trim().toLowerCase()
  return s ? guides.filter((g) => [g.brand, ...g.supportedModels].some((t) => t.toLowerCase().includes(s))) : guides
}
