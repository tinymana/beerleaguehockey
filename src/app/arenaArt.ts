/** The overhead rink's art: a few hundred files that only Classic and the developer screens use, so nobody else waits for them. */
import type Phaser from 'phaser';
import { ArenaRenderer } from '../match/view/arena/ArenaRenderer';
import { REGISTRY_KEY, REGISTRY_URL } from '../match/view/arena/registry';
import type { ArenaRegistry } from '../match/view/arena/registry';

export const arenaReady = (scene: Phaser.Scene): boolean => scene.cache.json.exists(REGISTRY_KEY);

/** Call from a scene's preload: the registry lists every file, and they are queued as soon as it arrives. */
export function loadArena(scene: Phaser.Scene): void {
  if (arenaReady(scene)) return;
  scene.load.json(REGISTRY_KEY, REGISTRY_URL);
  scene.load.once(`filecomplete-json-${REGISTRY_KEY}`, () => ArenaRenderer.queueAssets(scene.load, scene.cache.json.get(REGISTRY_KEY) as ArenaRegistry));
}
