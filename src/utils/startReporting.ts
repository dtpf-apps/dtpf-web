import { apiUrl } from 'api/utils/config';
import { initErrorTracking } from './errorTracking';

/**
 * The first import of `main.tsx`: an import runs before any line of the file that asks for it, so an
 * error thrown while the rest of the site loads was a blank page nobody was told about.
 */
initErrorTracking(apiUrl('/client-errors'));
