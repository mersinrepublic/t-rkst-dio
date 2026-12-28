# TÜRK STÜDİO — Mimari

Bu belge, depodaki gerçek kodun yapısını ve veri akışını açıklar. Tüm yollar `apps/api/src` ve `apps/mobile/lib` altına göredir.

## 1. Genel bakış

```
┌────────────────────────────┐       HTTPS / Bearer oturum        ┌────────────────────────────────────┐
│  Flutter uygulaması        │ ─────────────────────────────────▶ │  Fastify API (apps/api)            │
│  (Android / iOS, 21 ekran) │ ◀───────────────────────────────── │  - /api/auth/*   OAuth 2.0 + PKCE  │
│  TurkApi (core/api.dart)   │        WebSocket /ws (revizyon)    │  - /api/projects/*                 │
└─────────────┬──────────────┘                                    │  - /api/mcp/*    McpRegistry       │
              │ flutter_web_auth_2 (tarayıcı)                     └───────┬──────────────┬─────────────┘
              ▼                                                   ┌───────▼──────┐ ┌─────▼──────┐
      apis.roblox.com/oauth/v1/*                                  │ PostgreSQL 16│ │  Redis 7   │
      (Roblox hesabı, resmî OAuth)                                │ kalıcı veri  │ │ önbellek + │
                                                                  └──────────────┘ │ yayın/abone│
      apis.roblox.com/cloud/v2, /assets/v1, /universes/v1 …                        └────────────┘
      (Resmî Open Cloud API'leri — RobloxCloudClient)
```

- **Backend:** Node.js 20, TypeScript (strict), Fastify 4, `pg`, `ioredis`, `ws`, `zod`, `fast-xml-parser`. ESM (`"type": "module"`).
- **Mobil:** Flutter/Dart, harici durum yönetimi paketi yok (`StatefulWidget` + `TurkApi`), `flutter_secure_storage` ile oturum belirteci, `web_socket_channel` ile canlı revizyon olayları, `flutter_web_auth_2` ile OAuth.
- **Altyapı:** `infra/Dockerfile` (çok aşamalı build, root olmayan kullanıcı), `infra/docker-compose.yml` (PostgreSQL + Redis + API).

## 2. Kimlik doğrulama ve oturumlar

1. `GET /api/auth/start` → `RobloxOAuth.startAuthorization()`:
   - PKCE `code_verifier` + `code_challenge` (S256) ve rastgele `state` üretilir.
   - `state` → `{ verifier, ... }` Redis'e kısa TTL ile yazılır (tek kullanımlık).
   - Dönen `url`, `https://apis.roblox.com/oauth/v1/authorize` adresidir.
2. Kullanıcı Roblox'un kendi onay ekranında izin verir. Şifre veya çerez TÜRK STÜDİO'ya hiçbir zaman ulaşmaz.
3. Callback iki modda çalışır:
   - **A (mobil derin bağlantı):** `ROBLOX_REDIRECT_URI` sunucuya gelir; sunucu kodu değişir, oturum açar ve `MOBILE_CALLBACK_URL` (`turkstudio://oauth`) adresine `?session=<belirteç>` ile yönlendirir. Mobil, şemayı `/api/auth/config` içindeki `mobileRedirectScheme` alanından okur.
   - **B (doğrudan uygulamaya dönüş):** Roblox `turkstudio://oauth?code=…&state=…` adresine yönlendirir; uygulama `{code, state}` çiftini `POST /api/auth/callback`'e gönderir.
4. Sunucu `POST /oauth/v1/token` ile erişim + yenileme + ID belirteçlerini alır. Erişim belirteci süresi dolduğunda `RobloxOAuth` yenileme anahtarıyla otomatik yeniler.
5. Uygulamaya opak, rastgele bir **oturum belirteci** verilir. Veritabanında (`app_sessions`) yalnızca SHA-256 özeti tutulur; 7 gün geçerlidir ve `POST /api/auth/disconnect` ile iptal edilir.
6. Roblox'un erişim/yenileme/ID belirteçleri `oauth_sessions` tablosunda **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY`, rastgele IV + kimlik doğrulama etiketi) ile şifrelenir. Kullanıcının isteğe bağlı Open Cloud API anahtarı (BYOK) `users.api_key_enc` alanında aynı yöntemle şifrelenir.

İlgili dosyalar: `roblox/oauth.ts`, `services/session.ts`, `crypto.ts`, `config.ts`.

## 3. Roblox Open Cloud istemcisi

`roblox/client.ts` içindeki `ENDPOINTS` tablosu, resmî OpenAPI belgesinden doğrulanmış uç noktaları; her biri için izin verilen kimlik doğrulama yöntemini (`oauth` / `api-key`) ve gereken OAuth kapsamını tanımlar.

- `RobloxCloudClient.call(endpoint, params, options)`:
  - Yol parametrelerini doldurur; eksik parametrede `VALIDATION_ERROR` atar.
  - OAuth ile çağrıda `universeId` içeren her uçta `assertUniverseAccess` ile kullanıcının o universe'e gerçekten yetkili olduğunu doğrular.
  - Uç nokta OAuth'u desteklemiyorsa `UNSUPPORTED_BY_ROBLOX_API` (HTTP 422) döner; sessizce farklı bir yönteme düşmez.
  - Kapsam eksikse `INSUFFICIENT_SCOPE` (403) döner.
- Listede olmayan uç noktalar bilinçli olarak uygulanmamıştır (eski çerez tabanlı API'ler yoktur).

## 4. Place belgesi motoru (`place/`)

| Dosya | Görev |
|---|---|
| `xml.ts` | Kayıpsız (lossless) XML ayrıştırıcı/serileştirici. Dokunulmayan öznitelikler, CDATA, yorumlar, boşluklar ve SharedStrings tablosu bayt-bayt korunur. |
| `model.ts` | `PlaceDocument`: referent → düğüm indeksi, ebeveyn/çocuk ilişkileri, `createInstance`, `deleteInstance`, `reparentInstance`, `getPath`, `nodeSummary`, 13 temel servis. |
| `properties.ts` | Roblox özellik türleri: `CFrame` (konum + 3×3 dönme matrisi), `Vector3`, `Color3`/`Color3uint8`, `NumberRange`, `UDim2`, `BrickColor`, `Enum`, `Tags`, `Attributes`; `readEditorProperties` / `applyEditorProperty`. |
| `attributes.ts` | Roblox `AttributesSerialize` ikili biçiminin kodlanması/çözülmesi. |
| `operations.ts` | `PlaceOperation` türleri: `set_property`, `create_instance`, `delete_instance`, `reparent_instance`, `set_script_source`, `set_tags`, `set_attribute`, `delete_attribute`, `set_transform`, `batch`. Ayrıca `listScripts`, `publishWarnings`. |
| `luau.ts` | Luau sözcük çözümleyici + yapısal statik analiz (eşleşmeyen blok/son, kapanmamış dize, eksik `then`/`do` vb.), sembol listesi, arama ve öneri. |
| `binary.ts` | Sihirli başlıktan `.rbxl` (ikili) / `.rbxlx` (XML) algılama. |

**Biçim kuralları**

- `.rbxlx` → ayrıştırılır, düzenlenebilir belge olarak saklanır, her değişiklik yeni bir revizyon üretir.
- `.rbxl` (ikili) → **yalnızca değiştirilmeden geçiş (passthrough)** olarak içe aktarılır ve yayınlanabilir. Herhangi bir düzenleme aracı `UNSUPPORTED_FORMAT` (415) ile açıkça reddedilir.
- 20 MB üstü dosyalar Roblox varlık yükleme sınırı nedeniyle reddedilir (`MAX_PLACE_FILE_BYTES`).

## 5. Veritabanı şeması (`db/schema.sql`)

| Tablo | İçerik |
|---|---|
| `users` | Roblox kullanıcı kimliği, profil alanları, şifreli BYOK API anahtarı |
| `oauth_sessions` | Şifreli erişim/yenileme/ID belirteçleri, kapsamlar, kaynak bilgileri |
| `app_sessions` | Uygulama oturumlarının SHA-256 özetleri, süre, iptal zamanı |
| `universes` | Kullanıcının yetkili/bağladığı gerçek Universe kayıtları |
| `places` | Universe altındaki gerçek Place kayıtları ve son bilinen yayın sürümü |
| `favorites`, `recent_projects` | Kullanıcı tercihleri (gerçek deneyim kimliklerine bağlı) |
| `projects` | İçe aktarılan belge (`JSONB`), kaynak biçim, `current_revision`, `dirty`, `base_version` |
| `project_revisions` | Her değişikliğin işlem türü, yükü, yazarı |
| `project_snapshots` | Yedekleme modülünün anlık görüntüleri |
| `publish_operations` | Open Cloud yayın işlemleri (`operation_id`, durum, `file_sha256`, dönen `revision_id`) |
| `audit_log` | Tüm MCP çağrıları ve güvenlik olayları (hassas argümanlar maskelenir) |

Şema, `createDb` tarafından ilk bağlantıda otomatik uygulanır (`CREATE TABLE IF NOT EXISTS`).

## 6. MCP katmanı (`mcp/`)

- `context.ts`: `McpContext` (oturum, yapılandırma, db, önbellek, servisler, aktif proje), `tool()` tanım yardımcısı, `loadDocument` / `saveDocument`, `ok()` yanıt biçimi, `unsupported()`.
- `modules/*.ts`: 25 modül, toplam **204 araç**. Her araç `{ name, module, description, inputSchema, mutating?, requiresProject?, execute }` döndürür.
- `registry.ts`: `MCP_MODULES`, `ALL_TOOLS`, `TOOL_MAP`, `mcpToolDefinitions()` (MCP `tools/list` çıktısı) ve `McpRegistry.call()`.
  - Aktif proje: argümanlardaki `_activeProjectId` → yoksa kullanıcının Redis'teki aktif projesi. Argümandaki değer araç çalıştırılmadan önce temizlenir.
  - Her çağrı (başarılı veya başarısız) `audit_log` tablosuna yazılır; `apiKey`, `fileBase64`, `source`, `value`, `message` alanları maskelenir.
- `stdio.ts`: masaüstü MCP istemcileri için JSON-RPC 2.0 stdio sunucusu (`initialize`, `tools/list`, `tools/call`). `TURK_STUDIO_SESSION_TOKEN` ortam değişkenindeki gerçek oturumla çalışır.

Modül dağılımı ve tüm araçlar: [MCP_TOOLS.md](MCP_TOOLS.md) (registry'den `npm run docs:mcp` ile üretilir).

### `explorer.get_viewport`

3D Stüdyo ekranının veri kaynağıdır. Workspace altındaki tüm BasePart alt sınıflarını (Model/Folder içindekiler dahil) dolaşır; her parça için gerçek `Position`, `Size`, `CFrame` dönme matrisi, renk, saydamlık, yansıma, malzeme, şekil ve `Anchored` değerini döndürür. `limit` (varsayılan 1500, en fazla 5000) aşılırsa `truncated: true` ve gerçek toplam döner.

## 7. Yayınlama akışı

`ProjectService.publishProject(session, projectId, { confirm, published, expectedVersion })`:

1. `confirm === true` değilse `VALIDATION_ERROR` (400) — açık onay zorunlu.
2. Proje sahipliği ve `expectedVersion` çakışma kontrolü.
3. Kapsam kontrolü: `published=true` için `universe:publish` (veya `asset:write`), `published=false` için `universe-places:write`.
4. Güncel belge (veya ikili geçiş dosyası) serileştirilir, SHA-256 hesaplanır; boyut sınırı denetlenir.
5. `PATCH /assets/v1/assets/{placeId}` (multipart: `file` + `published`) → `operationId`.
6. `publish_operations` tablosuna `pending` kaydı yazılır, denetim kaydı düşülür.
7. `GET /assets/v1/operations/{operationId}` yoklanır; tamamlanınca dönen `response.revisionId` **doğrulanır ve yanıtta döndürülür**, proje `dirty=false` ve yeni `base_version` ile güncellenir.

İkili `.rbxl` projeleri yalnızca bu adımda, orijinal baytları değiştirilmeden gönderilir.

## 8. Mobil uygulama

- `lib/main.dart` → `TurkStudioApp` (`lib/core/app.dart`).
- Rotalar `app.dart` içindeki `routes` tablosunda; ekranlar parametrelerini `ModalRoute.of(context)?.settings.arguments` üzerinden `didChangeDependencies` içinde okur (Flutter'da `initState` sırasında `ModalRoute.of` çağrılamaz).
- `TurkApi` (`core/api.dart`): temel URL `--dart-define=TURK_STUDIO_API=…` (varsayılan `http://10.0.2.2:8080`), belirteç `flutter_secure_storage`'da, her istekte `Authorization: Bearer`.
- **21 ekran:** Splash, Login, Home, Experiences, Experience Detail, Import, Workspace, Explorer, Properties, Luau Editor, Terrain, Lighting, Animation & UI, 3D Studio, MCP Panel, AI Assistant, Toolbox, Save & Publish, Versions, Settings (ve bunların ortak bileşenleri).
- **3D Stüdyo:** `explorer.get_viewport` yanıtındaki gerçek parçaları cihazda perspektif projeksiyonla çizer (`CustomPainter`); sürükle = yörünge döndürme, iki parmak = yakınlaştırma, tel kafes/gölgeli görünüm. Yalnızca kutu geometrisi çizilir.
- **MCP Paneli:** `/api/mcp/tools` listesini modül filtreleri ve arama ile gösterir; her araç için JSON Schema ve JSON argüman alanı sunar, `/api/mcp/call` ile gerçek çağrı yapar ve `structuredContent` yanıtını gösterir.
- **AI Asistan:** `ai.*` araçlarını (yapı inceleme, riskli desenler, kullanılmayan scriptler, özellik önerileri, yayın riski, script özeti) çağırır; harici LLM yoktur.
- `android/` ve `ios/` klasörleri depoda yoktur; CI `flutter create` ile üretir, `tool/patch_platforms.py` `turkstudio://oauth` derin bağlantısını ekler.

## 9. Dağıtım

- **Docker:** `docker compose -f infra/docker-compose.yml up --build` → postgres (healthcheck), redis (AOF), api (8080). `npm run build` `dist/db/schema.sql` dosyasını `dist/` yanına kopyalar.
- **CI/CD:** `.github/workflows/ci.yml` (backend + mobil), `android.yml` (APK + AAB), `ios.yml` (imzasız IPA, macOS), `release.yml` (`v*` etiketi → GitHub Release).
