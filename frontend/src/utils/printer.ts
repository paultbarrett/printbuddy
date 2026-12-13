import { appAssetPath } from './assetPaths';
import { api, type PrintQueueItem, type Printer, type PrinterStatus } from '../api/client';
import { forcedColorsMatch } from './amsHelpers';
import { mapModelCode } from './printerModel';
import { PRINTER_MODEL_GROUPS } from './printerModels';

const PRINTER_IMAGE_BASE = '/img/printers';
const DEFAULT_PRINTER_IMAGE = `${PRINTER_IMAGE_BASE}/default.png`;

const MODEL_IMAGE_ALIASES: Array<[RegExp, string]> = [
  [/^(?:x1e|x1e.*)$/, 'x1e'],
  [/^(?:x1c|x1carbon|x1.*carbon.*)$/, 'x1c'],
  [/^x1$/, 'x1c'],
  [/^(?:x2d|n6)$/, 'x2d'],
  [/^(?:a2l|n9|bambulaba2l)$/, 'a2l'],
  [/^h2dpro$/, 'h2dpro'],
  [/^h2d$/, 'h2d'],
  [/^h2c$/, 'h2c'],
  [/^(?:h3c|n10)$/, 'h3c'],
  // Bambu Studio's own P3C render (resources/images/printer_thumbnail_N11_png.png, #3737).
  [/^(?:p3c|n11)$/, 'p3c'],
  [/^h2s$/, 'h2d'],
  [/^o1c$/, 'o1c'],
  [/^o1e$/, 'o1e'],
  [/^o1s$/, 'o1s'],
  [/^p2s$/, 'p2s'],
  [/^p1s$/, 'p1s'],
  [/^p1p$/, 'p1p'],
  [/^a1mini$/, 'a1mini'],
  [/^a1f$/, 'a1f'],
  [/^a1$/, 'a1'],
  [/^elegooneptune3$/, 'elegoo-neptune-3'],
  [/^elegooneptune3pro$/, 'elegoo-neptune-3-pro'],
  [/^elegooneptune3plus$/, 'elegoo-neptune-3-plus'],
  [/^elegooneptune3max$/, 'elegoo-neptune-3-max'],
  [/^elegooneptune4$/, 'elegoo-neptune-4'],
  [/^elegooneptune4pro$/, 'elegoo-neptune-4-pro'],
  [/^elegooneptune4plus$/, 'elegoo-neptune-4-plus'],
  [/^elegooneptune4max$/, 'elegoo-neptune-4-max'],
  [/^elegoocentauricarbon$/, 'elegoo-centauri-carbon'],
  [/^crealityk2plus$/, 'creality-k2-plus'],
  [/^crealityk1c$/, 'creality-k1c'],
  [/^crealityk1$/, 'creality-k1'],
  [/^(?:snapmakeru1|u1)$/, 'snapmaker-u1'],
  [/^prusacoreone$/, 'prusa-core-one'],
  [/^prusamk4s$/, 'prusa-mk4s'],
  [/^prusamk4$/, 'prusa-mk4'],
  [/^prusamk39s$/, 'prusa-mk3.9S'],
  [/^prusamk39$/, 'prusa-mk3.9'],
  [/^prusamk35s$/, 'prusa-mk3.5S'],
  [/^prusamk35$/, 'prusa-mk3.5'],
  [/^prusaxl$/, 'prusa-xl'],
  [/^prusamini$/, 'prusa-mini+'],
  [/^prusamk3s$/, 'prusa-mk3s+'],
  [/^(?:klipper|prusalink|octoprint|genericklipperprinter|genericfdmprinter)$/, 'generic-printer'],
];

function normalizePrinterModel(model: string): string {
  return model.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function printerImagePath(filename: string): string {
  return appAssetPath(`${PRINTER_IMAGE_BASE}/${filename}`);
}

export function getDefaultPrinterImage(): string {
  return appAssetPath(DEFAULT_PRINTER_IMAGE);
}

export function getPrinterDisplayImage(printer: Pick<Printer, 'id' | 'model' | 'custom_image_filename'>): string {
  return printer.custom_image_filename
    ? api.getPrinterCustomImageUrl(printer.id, printer.custom_image_filename)
    : getPrinterImage(printer.model);
}

export function getPrinterImage(model: string | null | undefined): string {
  if (!model) return getDefaultPrinterImage();
  const normalizedModel = normalizePrinterModel(model);
  const imageKey = MODEL_IMAGE_ALIASES.find(([pattern]) => pattern.test(normalizedModel))?.[1];
  return imageKey ? printerImagePath(`${imageKey}.png`) : getDefaultPrinterImage();
}

// Ceiling for every chamber-temperature target the UI accepts (manual set,
// preheat filament map, per-item preheat override, chamber quick-select
// presets). Mirrors backend MAX_CHAMBER_TEMP_C in
// backend/app/utils/printer_models.py — keep the two in sync. The H2 series
// (H2C / H2D / H2D Pro / H2S) and X2D heat the chamber to 65 °C; X1E tops out
// at 60 and its firmware clamps anything higher.
export const MAX_CHAMBER_TEMP_C = 65;


// G-code interchange families (#2578). Mirrors backend GCODE_COMPAT_FAMILIES
// in backend/app/utils/printer_models.py — keep the two in sync. A sliced 3MF
// may target a different model ONLY within its family; everything else is
// exact-match only.
const GCODE_COMPAT_FAMILIES: ReadonlyArray<ReadonlySet<string>> = [
  new Set(['X1', 'X1C', 'X1E', 'P1P', 'P1S']),
];
// Bare names mapModelCode does not know (the backend's _GCODE_MODEL_ALIASES).
const GCODE_MODEL_ALIASES: Readonly<Record<string, string>> = { X1CARBON: 'X1C', A1M: 'A1MINI' };

// Any spelling to one form, as the backend's is_gcode_compatible does (#3843):
// SSDP codes ("C12", which a saved printer's model can be) and long names
// ("Bambu Lab X1 Carbon") first, or the dialog refuses a printer the queue
// accepts.
function gcodeModelKey(model: string): string {
  const short = mapModelCode(model.trim().replace(/^bambu\s*lab\s+/i, ''));
  const key = short.toUpperCase().replace(/[\s-]/g, '');
  return GCODE_MODEL_ALIASES[key] ?? key;
}

/** True when G-code sliced for one model may be dispatched to the other.
 *  Unknown/missing metadata on either side returns true (can't validate). */
export function isGcodeCompatible(
  slicedForModel: string | null | undefined,
  targetModel: string | null | undefined,
): boolean {
  if (!slicedForModel || !targetModel) return true;
  const a = gcodeModelKey(slicedForModel);
  const b = gcodeModelKey(targetModel);
  if (a === b) return true;
  return GCODE_COMPAT_FAMILIES.some((family) => family.has(a) && family.has(b));
}

const BAMBU_MODELS: ReadonlySet<string> = new Set(
  PRINTER_MODEL_GROUPS.filter((group) => group.label.startsWith('Bambu Lab')).flatMap((group) =>
    group.options.map((option) => gcodeModelKey(option.value)),
  ),
);

/** {@link isGcodeCompatible} for one printer the user picked (the backend's
 *  named_printer_mismatch_message). Other makers' model names are free text and
 *  differ from the slicer's own, so a difference says nothing unless a Bambu
 *  Lab printer is on one side of it. */
export function isGcodeCompatibleWithPrinter(
  slicedForModel: string | null | undefined,
  printerModel: string | null | undefined,
): boolean {
  if (!slicedForModel || !printerModel) return true;
  if (!BAMBU_MODELS.has(gcodeModelKey(slicedForModel)) && !BAMBU_MODELS.has(gcodeModelKey(printerModel))) return true;
  return isGcodeCompatible(slicedForModel, printerModel);
}

export function getWifiStrength(rssi: number): { labelKey: string; color: string; bars: number } {
  if (rssi >= -50) return { labelKey: 'printers.wifiSignal.excellent', color: 'text-bambu-green', bars: 4 };
  if (rssi >= -60) return { labelKey: 'printers.wifiSignal.good', color: 'text-bambu-green', bars: 3 };
  if (rssi >= -70) return { labelKey: 'printers.wifiSignal.fair', color: 'text-yellow-400', bars: 2 };
  if (rssi >= -80) return { labelKey: 'printers.wifiSignal.weak', color: 'text-orange-400', bars: 1 };
  return { labelKey: 'printers.wifiSignal.veryWeak', color: 'text-red-400', bars: 1 };
}


/** Gcode states with no print loaded. */
export const IDLE_PRINTER_STATES = ['IDLE', 'FINISH', 'FAILED'];

/** Gcode states in which a print is loaded or starting (mirrors the backend's ACTIVE_PRINT_STATES). */
export const ACTIVE_PRINT_STATES = ['RUNNING', 'PAUSE', 'PREPARE', 'SLICING'];

/**
 * True when a queue item aimed at this printer would start now rather than wait.
 *
 * Every print Printbuddy sends goes through the queue, so this is not "can we
 * print at all" — it is "will ASAP mean now". The PrintModal uses it to promise
 * a later start, and the printer card uses it to say whether a dropped file
 * prints or queues. Both must agree, or the card promises one thing and the
 * modal immediately says another.
 */
export function isPrinterCurrentlyDispatchable(status: PrinterStatus | undefined): boolean {
  if (!status?.connected) return false;
  if (status.awaiting_plate_clear) return false;
  // A parked drying timer (#2896) never ends, so it does not hold a print back.
  if (status.ams?.some((ams) => ams.dry_time > 0 && !ams.dry_countdown_stalled)) return false;
  return IDLE_PRINTER_STATES.includes(status.state ?? '');
}

/**
 * Filters queue items based on printer compatibility (filament types and colors).
 * Mirrors backend _find_idle_printer_for_model() logic.
 * @param items - Array of queue items to filter
 * @param loadedFilamentTypes - Set of loaded filament types (e.g., "PLA", "PETG")
 * @param loadedFilaments - Set of loaded filament type+color pairs (e.g., "PLA:ffffff", "PETG:ff0000")
 * @param loadedVariants - Set of loaded type+color+tray_info_idx triples
 *   (e.g., "PLA:ffffff:GFA01"; the idx is "" for custom/third-party spools). Used to
 *   distinguish Bambu PLA sub-variants (Basic GFA00 / Matte GFA01 / Silk GFA06) that
 *   share a base type+colour, mirroring the backend _get_missing_force_color_slots (#2650).
 *   When omitted, force matching falls back to type+colour so the hint is never stricter
 *   than the data available.
 * @returns Array of compatible queue items
 */
/**
 * The alternative of a queue job that a printer of ``printerModel`` would print
 * (#3815), or undefined for a job without alternatives or an unknown model.
 */
export function queueAlternativeFor(item: PrintQueueItem, printerModel?: string | null) {
  const model = printerModel?.toLowerCase();
  if (!model || !item.variants?.length) return undefined;
  return item.variants.find((v) => v.target_model.toLowerCase() === model);
}

export function filterCompatibleQueueItems(
  items: PrintQueueItem[],
  loadedFilamentTypes?: Set<string>,
  loadedFilaments?: Set<string>,
  loadedVariants?: Set<string>,
  printerModel?: string | null,
): PrintQueueItem[] {
  return items.filter(job => {
    // A job bound to one printer has no printer left to choose, and the backend
    // never gates it on filament: the scheduler maps its trays at dispatch. Such
    // a job can carry overrides — one moved from "Any P2S" to a specific P2S
    // keeps its colour (#3133) — and filtering on them would hide a job that is
    // going to run from the card of the printer it is going to run on.
    if (job.printer_id != null) return true;

    // A job with alternatives is checked against the one for this printer's
    // model, as the scheduler does: each slice has its own filament needs (#3815).
    const alternative = queueAlternativeFor(job, printerModel);
    const item = alternative
      ? {
          ...job,
          required_filament_types: alternative.required_filament_types ?? null,
          filament_overrides: alternative.filament_overrides ?? null,
        }
      : job;

    // Type check: all required filament types must be loaded
    if (item.required_filament_types && item.required_filament_types.length > 0 && loadedFilamentTypes !== undefined) {
      if (!item.required_filament_types.every((t: string) => loadedFilamentTypes.has(t.toUpperCase()))) {
        return false;
      }
    }

    // Color check: evaluate force_color_match per slot
    // Only apply when loadedFilaments is provided (not undefined).
    // An empty Set means no filaments are loaded — force-matched slots cannot match.
    if (item.filament_overrides && item.filament_overrides.length > 0 && loadedFilaments !== undefined) {
      const forceOverrides = item.filament_overrides.filter(o => o.force_color_match === true);
      const prefOverrides = item.filament_overrides.filter(o => o.force_color_match !== true);

      // All force-matched slots must have an exact type+color match — and, when the
      // override carries a tray_info_idx, the same variant too (a loaded tray with a
      // blank idx still satisfies it, matching the backend's type+colour fallback).
      if (forceOverrides.length > 0) {
        // A colour no eye tells apart counts as the same colour (#3763), as in the scheduler.
        const holds = (keys: Iterable<string>, oType: string, oColor: string, idx?: (key: string) => boolean) =>
          Array.from(keys).some(key => {
            const [type, color] = key.split(':');
            return type === oType && forcedColorsMatch(color, oColor) && (!idx || idx(key));
          });
        const allForceMatch = forceOverrides.every(o => {
          const oType = (o.type || '').toUpperCase();
          const oColor = (o.color || '').replace('#', '').toLowerCase().slice(0, 6);
          const oIdx = o.tray_info_idx || '';
          // No variant on the override, or no variant data supplied → type+colour only.
          if (!oIdx || loadedVariants === undefined) {
            return holds(loadedFilaments, oType, oColor);
          }
          // Variant-specific: same idx, or a same-colour tray that reports no idx.
          return holds(loadedVariants, oType, oColor, key => {
            const keyIdx = key.split(':')[2] ?? '';
            return keyIdx === oIdx || keyIdx === '';
          });
        });
        if (!allForceMatch) return false;
      }

      // Preference-only overrides: at least one color must match (existing behaviour)
      if (prefOverrides.length > 0 && forceOverrides.length === 0) {
        const hasColorMatch = prefOverrides.some(o => {
          const oType = (o.type || '').toUpperCase();
          const oColor = (o.color || '').replace('#', '').toLowerCase().slice(0, 6);
          return loadedFilaments.has(`${oType}:${oColor}`);
        });
        if (!hasColorMatch) return false;
      }
    }

    return true;
  });
}
