// One part of guideWays on a thread of its own (tools/landmap.js): the hops, or one stop.
import { parentPort, workerData } from 'node:worker_threads';
import { makeLand } from '../../src/farLand.js';
import { guideWays } from './guideWays.js';

const { map, only } = workerData, said = [];
const got = guideWays(map, makeLand({ salt: map.salt, rare: map.rare, valley: map.motorways[0].pts }), (t) => said.push(t), only);
parentPort.postMessage({ ...got, said });
