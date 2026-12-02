// Verze Projekt manageru = package.json (mění ji scripts/release.py spolu s VERSION a CHANGELOG.md).
import balicek from '../package.json' with { type: 'json' };

export const VERZE = balicek.version;
