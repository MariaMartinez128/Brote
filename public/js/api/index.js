// CLIENTE DE LA API · punto de entrada. La capa de presentación solo importa esto:
//   import { api, onSessionExpired } from '../api/index.js';   api.tasks.create({...})
import { auth } from './auth.js';
import { user } from './user.js';
import { tasks } from './tasks.js';
import { world } from './world.js';
import { moods, phrases } from './moods.js';
import { admin } from './admin.js';

export { onSessionExpired } from './http.js';
export const api = { auth, user, tasks, world, moods, phrases, admin };
