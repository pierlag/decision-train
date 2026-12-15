# Third-party notices / Mentions des tiers

The [MIT license](LICENSE) covers this project's own source and documentation. Dependencies retain their original terms. No Azure service, model weights, Microsoft marks, or right to use them is licensed by this repository.

La [licence MIT](LICENSE) couvre le code et la documentation propres au projet. Les dépendances conservent leurs licences. Le dépôt ne concède aucun droit sur les services, les poids du modèle ou les marques de Microsoft.

The browser bundle includes the following components. Vite copies their license files from `public/licenses/` to `dist/client/licenses/`; keep those files with redistributed builds.

| Component | Rights holder / attribution | License |
|---|---|---|
| React | Meta Platforms, Inc. and affiliates | [MIT](public/licenses/react/LICENSE.txt) |
| React DOM | Meta Platforms, Inc. and affiliates | [MIT](public/licenses/react-dom/LICENSE.txt) |
| Scheduler | Meta Platforms, Inc. and affiliates | [MIT](public/licenses/scheduler/LICENSE.txt) |
| Atkinson Hyperlegible | Braille Institute of America, Inc. | [SIL OFL 1.1](public/licenses/atkinson-hyperlegible/LICENSE.txt) |
| JetBrains Mono | The JetBrains Mono Project Authors | [SIL OFL 1.1](public/licenses/jetbrains-mono/LICENSE.txt) |
| Lilita One | Juan Montoreano | [SIL OFL 1.1](public/licenses/lilita-one/LICENSE.txt) |
| Mountains of Christmas | Copyright (c) 2010 2011, Font Diner, Inc DBA Tart Workshop, with Reserved Font Name "Mountains of Christmas" | [Apache 2.0](public/licenses/mountains-of-christmas/LICENSE.txt) |

Font files are supplied by the matching [Fontsource](https://fontsource.org/) npm packages. The SVG diorama is drawn by the application; there are no external photographs, maps or datasets in this source release. The server loads `@azure/identity` from `node_modules` at runtime. Other server and development dependencies are listed and pinned in `package-lock.json`; their license files are in the installed packages. Keep those notices when redistributing dependencies.
