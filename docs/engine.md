# Using the engine from another product

The contract is `engine/v1` in `packages/engine/src/contract.ts`. Changes are additive only. A breaking change gets a new name.

| Import | Use |
| --- | --- |
| `@mis/engine/contract` | Types, event names, default settings. No dependencies. |
| `@mis/engine/browser` | `loadModels(base)`, `openFile(file)` |
| `@mis/engine/node` | `loadModels()`, `openVideo(path)`, `jpeg(pixels)` |
| `@mis/engine` | `analyse(source, models, options, onProgress, onEvent)` |

```ts
import { analyse } from '@mis/engine';
import { loadModels, openFile } from '@mis/engine/browser';
const result = await analyse(await openFile(file), await loadModels('/engine/v1/'), { scene: { zones: [] } });
```

`npm run build` puts the browser files in `apps/web/dist/engine/v1/`. Copy that folder to your own site. The page needs `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` for more than one thread, and `'wasm-unsafe-eval'` in its content security policy.

**Each product runs its own copy.** There is no shared server, so neither product can see the other's footage, events or accounts. An exchange of data between products would need a separate, authorised integration, and none exists.

Collision detection is in `DEFAULT_RULES.disabled` because it raises too many false alarms.
