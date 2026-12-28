# TÜRK STÜDİO

**Gerçek Roblox hesabı · gerçek Place verisi · gerçek Open Cloud yayını.**
Roblox Studio'nun mobil bir kopyası değil; kullanıcının kendi Roblox hesabına OAuth 2.0 ile bağlanan, gerçek deneyim/Place kayıtlarını resmî Open Cloud API'lerinden okuyan, Roblox Studio'dan dışa aktarılmış gerçek `.rbxlx` dosyasını kendi mobil arayüzünde düzenleyen ve onay alarak gerçek Place'e geri yayınlayan bir platformdur.

> Bu depo, Roblox Corporation ile bağlantılı veya onun tarafından onaylanmış resmî bir ürün değildir.
> Hiçbir yerde kullanıcı şifresi veya `.ROBLOSECURITY` çerezi istenmez, toplanmaz ya da saklanmaz.

---

## 1. Ne gerçek, ne değil?

| Alan | Durum | Nasıl |
|---|---|---|
| Roblox hesabına giriş | ✅ Gerçek | Resmî OAuth 2.0 Authorization Code + PKCE (`apis.roblox.com/oauth/v1/*`), yenileme anahtarı AES-256-GCM ile şifreli |
| Yetkili deneyimler (Universe) | ✅ Gerçek | `POST /oauth/v1/token/resources` ile OAuth onayında verilen kaynaklar + kullanıcının bağladığı Universe ID'ler (`GET /cloud/v2/universes/{id}`) |
| Place listesi | ✅ Gerçek | `/universe-session-metadata-service/v1/universes/{id}/places` + root place + doğrulanmış place kimlikleri |
| Place dosyası **indirme** | ⛔ Resmî API yok | Roblox üçüncü taraflara mevcut place dosyasını indirme izni vermez. Kullanıcı Roblox Studio'dan (Yetkili Yayıncı) `.rbxlx` dışa aktarır ve uygulamaya içe aktarır. Asla sahte içerik üretilmez. |
| `.rbxlx` okuma / düzenleme / geri yazma | ✅ Gerçek | Kayıpsız (lossless) XML ayrıştırıcı; dokunulmayan özellikler, script boşlukları, CDATA ve SharedStrings bayt-bayt korunur |
| `.rbxl` (ikili) | ⚠️ Sınırlı | Sihirli başlık doğrulanır, **değiştirilmeden** yayınlanabilir (passthrough). İkili biçim düzenlenemez; düzenlemek için `.rbxlx` gerekir |
| Explorer / Properties / Luau / Terrain / Lighting / UI / Ses / VFX | ✅ Gerçek | Tümü gerçek belge verisi üzerinde çalışır; değişiklikler belgeye yazılır ve revizyon olarak kaydedilir |
| 3D önizleme | ✅ Gerçek veri | `explorer.get_viewport` ile Workspace'teki gerçek BasePart'ların konum/boyut/CFrame/renk verisi cihaz üzerinde perspektif çizilir (kutu geometrisi) |
| Luau statik analiz | ✅ Yerel | Sözcüksel + yapısal çözümleyici (eşleşmeyen blok, kapanmamış string, `then`/`do` eksikleri vb.) |
| Open Cloud yayınlama | ✅ Gerçek | `PATCH /assets/v1/assets/{placeId}` (multipart) + Operation yoklama; `confirm: true` olmadan yazma yok; dönen `revisionId` doğrulanır |
| MCP | ✅ Gerçek | 25 modül · 204 araç ([docs/MCP_TOOLS.md](docs/MCP_TOOLS.md)); HTTP `/api/mcp/call` + stdio JSON-RPC sunucusu + mobil MCP Paneli |
| AI Asistan | ✅ Gerçek (yerel) | Harici LLM yok; `ai.*` araçları gerçek belge üzerinde deterministik analiz yapar (yapı raporu, riskli desenler, kullanılmayan scriptler, özellik önerileri, yayın riski) |

Ayrıntılı resmî API sınırları ve gerekçeleri: [docs/LIMITATIONS.md](docs/LIMITATIONS.md)

---

## 2. Mimari

```
turk-studio/
├─ apps/
│  ├─ api/                         Node.js 20 + TypeScript + Fastify
│  │  ├─ src/
│  │  │  ├─ index.ts               HTTP + WebSocket sunucusu
│  │  │  ├─ config.ts              Ortam değişkenleri doğrulaması
│  │  │  ├─ roblox/oauth.ts        OAuth 2.0 + PKCE, token yenileme
│  │  │  ├─ roblox/client.ts       Open Cloud uç nokta tablosu + yetki/scope denetimi
│  │  │  ├─ services/session.ts    Oturumlar, AES-256-GCM, BYOK API anahtarı, denetim kaydı
│  │  │  ├─ services/projects.ts   Universe/Place, import/export, revizyon, yayınlama
│  │  │  ├─ place/                 .rbxlx motoru
│  │  │  │  ├─ xml.ts              Kayıpsız XML ayrıştırıcı/serileştirici
│  │  │  │  ├─ model.ts            Instance ağacı, referent indeksi, servisler
│  │  │  │  ├─ properties.ts       CFrame/Vector3/Color3/Attributes/Tags oku-yaz
│  │  │  │  ├─ operations.ts       set_property, create/delete/reparent, set_transform, batch…
│  │  │  │  ├─ luau.ts             Luau tokenizer + statik analiz + arama + autocomplete
│  │  │  │  ├─ attributes.ts       Roblox AttributesSerialize ikili kodlaması
│  │  │  │  └─ binary.ts           .rbxl/.rbxlx biçim algılama
│  │  │  ├─ mcp/                   McpRegistry + 25 modül (204 araç) + stdio MCP sunucusu
│  │  │  └─ db/schema.sql          PostgreSQL şeması (otomatik uygulanır)
│  │  └─ tests/                    Vitest: gerçek 100 KB rbx-dom `.rbxlx` fixture'ı ile
│  └─ mobile/                      Flutter / Dart (iOS + Android)
│     ├─ lib/core/                 TurkApi, EditorState, tema
│     ├─ lib/screens/              21 ekran (aşağıda)
│     ├─ test/                     Widget testleri
│     └─ tool/patch_platforms.py   Android deep-link + iOS URL şeması yaması
├─ infra/                          Dockerfile + docker-compose.yml (Postgres 16, Redis 7, API)
├─ docs/                           ARCHITECTURE.md, LIMITATIONS.md, MCP_TOOLS.md
├─ scripts/generate-mcp-docs.mjs   MCP kataloğunu registry'den üretir
└─ .github/workflows/              CI, Android APK/AAB, iOS IPA, Release
```

### Temel veri akışı

1. **Giriş:** Mobil uygulama → `GET /api/auth/start` (PKCE challenge + state Redis'e yazılır) → Roblox onay ekranı → callback → `POST /oauth/v1/token` → şifreli yenileme anahtarı + opak oturum belirteci (Bearer).
2. **Keşif:** `GET /api/universes` → OAuth kaynakları + bağlanan Universe'ler; `GET /api/universes/:id/places` → gerçek Place kayıtları.
3. **İçe aktarma:** Kullanıcı Studio'dan aldığı `.rbxlx`/`.rbxl` dosyasını `POST /api/projects/import?universeId=&placeId=` ile gönderir. Sunucu biçimi doğrular, XML'i ayrıştırır, `projects` + revizyon 1 olarak kaydeder.
4. **Düzenleme:** Mobil ekranlar `/api/mcp/call` üzerinden `explorer.*`, `properties.*`, `luau.*`, `terrain.*`, `lighting.*`, `ui.*`, `animation.*` araçlarını çağırır. Her yazma işlemi belgeyi günceller, `current_revision`'ı artırır, `project_revisions`'a kaydeder, denetim kaydı yazar ve WebSocket kanalına `project:<id>` olayı yayınlar.
5. **Yayınlama:** `POST /api/projects/:id/publish` → önce `confirm: true` ve sürüm çakışması kontrolü → güncel belge serileştirilir → `PATCH /assets/v1/assets/{placeId}` multipart (`file` + `published`) → `Operation` yoklanır → dönen yeni `revisionId` yanıt olarak döner ve projeye işlenir.

---

## 3. Hızlı başlangıç

### Gereksinimler
- Node.js ≥ 20, npm ≥ 10
- PostgreSQL 16 + Redis 7 (veya Docker)
- Flutter 3.50.x (mobil derleme için; CI'da kurulur)

### 3.1 Ortam değişkenleri

```bash
cp .env.example .env
# TOKEN_ENCRYPTION_KEY: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# SESSION_SECRET: rastgele 64 hex
# ROBLOX_CLIENT_ID / ROBLOX_CLIENT_SECRET / ROBLOX_REDIRECT_URI: Roblox Creator Dashboard > OAuth 2.0
```

Roblox OAuth uygulamasında redirect URI olarak `.env`'deki `ROBLOX_REDIRECT_URI` ile **birebir aynı** adresi kaydedin. Mobil için iki mod desteklenir:

- **A (önerilen):** `ROBLOX_REDIRECT_URI=https://<sunucu>/api/auth/callback` + `MOBILE_CALLBACK_URL=turkstudio://oauth`. Backend kodu değişir ve uygulamaya `turkstudio://oauth?session=<oturum>` ile yönlendirir (`mobileRedirectScheme` `/api/auth/config` üzerinden mobilden okunur).
- **B:** Roblox doğrudan `turkstudio://oauth` adresine yönlendirir; uygulama `code` + `state` değerlerini `POST /api/auth/callback`'e gönderir.

### 3.2 Docker ile tek komut

```bash
docker compose -f infra/docker-compose.yml up --build
curl http://localhost:8080/health
# {"status":"ok","service":"turk-studio","modules":25,"tools":204}
```

### 3.3 Yerel geliştirme

```bash
npm ci
npm run typecheck
npm test
npm run dev        # http://localhost:8080
npm run build && npm start
npm run mcp        # stdio MCP sunucusu (TURK_STUDIO_SESSION_TOKEN gerekir)
npm run docs:mcp   # docs/MCP_TOOLS.md dosyasını registry'den üretir
```

### 3.4 Mobil uygulama

```bash
cd apps/mobile
flutter pub get
flutter run   # Android emülatörü: 10.0.2.2:8080; iOS simülatörü: localhost:8080
```

Gerçek iPhone/iPad kullanıyorsanız giriş ekranındaki **TÜRK STÜDİO API adresi** alanına backend çalışan bilgisayarın aynı Wi-Fi ağındaki IPv4 adresini girin (ör. `http://192.168.1.20:8080`) ve **Bağlantıyı Test Et** düğmesine basın. Backend `0.0.0.0:8080` üzerinde dinler; Windows Güvenlik Duvarı'nda gelen TCP 8080'e izin verin. iOS simülatöründeki `localhost`, yalnızca simülatörün çalıştığı Mac bilgisayara işaret eder; fiziksel iPhone'da `localhost` veya Android'e özel `10.0.2.2` kullanılmaz.

`android/` ve `ios/` klasörleri depoda tutulmaz; CI (veya geliştirici) `flutter create --org com.turkstudio --project-name turk_studio --platforms=android,ios .` ile üretir ve `python3 tool/patch_platforms.py` ile `turkstudio://oauth` deep-link'i eklenir.

---

## 4. HTTP API

Tüm korumalı uçlar `Authorization: Bearer <session>` ister.

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/health` | Sağlık + modül/araç sayısı |
| GET | `/api/auth/config` | OAuth client ID, redirect URI, kapsamlar, mobil şema |
| GET | `/api/auth/start?sessionToken=` | PKCE yetkilendirme URL'i üretir |
| GET/POST | `/api/auth/callback` | Kodu değişir, oturum açar (GET mobilde yönlendirir) |
| GET | `/api/me` | Profil, kapsamlar, verilen kaynaklar, API anahtarı durumu |
| POST | `/api/auth/disconnect` | Oturumu iptal eder |
| PUT | `/api/settings/api-key` | BYOK Open Cloud API anahtarını şifreli kaydeder |
| GET | `/api/universes` | Yetkili + bağlanan gerçek Universe'ler |
| POST | `/api/universes/link` | Bilinen Universe ID'yi resmî API'den doğrulayıp bağlar |
| GET | `/api/universes/:universeId/places` | Gerçek Place listesi + uyarılar |
| POST | `/api/projects/import?universeId=&placeId=` | `.rbxlx`/`.rbxl` içe aktarır (`application/octet-stream` veya `{fileBase64}`) |
| GET | `/api/projects` | Kullanıcının projeleri + aktif proje |
| POST | `/api/projects/:id/activate` | Aktif projeyi seçer |
| GET | `/api/projects/:id` | Proje, özet, örnek ağacı |
| GET | `/api/projects/:id/export` | Güncel dosyayı indirir (`X-Content-Sha256`) |
| POST | `/api/projects/:id/operations` | `{operation}` — Place mutasyonu uygular, revizyon üretir |
| POST | `/api/projects/:id/publish` | `{confirm:true, published, expectedVersion?}` — gerçek Open Cloud yayını |
| GET | `/api/mcp/modules` | Modül başına araç sayıları |
| GET | `/api/mcp/tools` | 204 aracın JSON Schema tanımları |
| POST | `/api/mcp/call` | `{name, arguments}` — gerçek MCP aracı çalıştırır |
| WS | `/ws?token=` | Proje revizyon olayları (`project:<id>`) |

### Place işlemleri (`POST /api/projects/:id/operations`)

`set_property` · `create_instance` · `delete_instance` · `reparent_instance` · `set_script_source` · `set_tags` · `set_attribute` · `delete_attribute` · `set_transform` · `batch`

---

## 5. MCP

- **25 modül · 204 araç** — tam liste: [docs/MCP_TOOLS.md](docs/MCP_TOOLS.md)
- Modüller: Account, Experience, Place, Explorer, Properties, Luau, Terrain, Asset, Animation, Physics, Lighting, Publishing, Open Cloud, Debugging, Project, Version, Collaboration, Toolbox, UI, Security, DataStore, Analytics, Build, Backup, AI.
- Her araç: yetki/kapsam denetimi, aktif proje sahipliği kontrolü, hata yönetimi ve `audit_log` kaydı yapar. Yazma araçları `mutating: true` ile işaretlidir.
- **HTTP:** `POST /api/mcp/call` (mobil uygulama bunu kullanır).
- **stdio:** `npm run mcp` — MCP istemcileri için JSON-RPC (`initialize`, `tools/list`, `tools/call`). `TURK_STUDIO_SESSION_TOKEN` ortam değişkeni ile gerçek oturum doğrulanır.
- Resmî API'nin üçüncü taraflara kapalı olduğu işlemler (ör. ağaç içi Studio cloud düzenleme, place indirme) `UNSUPPORTED_BY_ROBLOX_API` (HTTP 422) olarak açıkça döner.

---

## 6. Mobil ekranlar (Flutter)

Giriş (Splash) · Roblox hesabı bağlama · Ana panel · Deneyimler (Oyunlarım / Kişisel / Grup / Yetkili / Son açılan / Favoriler, arama + sıralama) · Deneyim detayı · Place listesi · **Place içe aktarma** · **Çalışma alanı** · **Explorer** · **Properties** · **Luau Script Editor** · Terrain · Lighting · Animasyon & UI & Ses/VFX · **3D Stüdyo** (gerçek parça geometrisi) · **MCP Paneli** · **AI Asistan** · Toolbox & MCP kataloğu · Kaydet & Yayınla · Sürümler & Yedekler · Ayarlar & Güvenlik.

- Tüm ekranlar gerçek API uçlarına bağlıdır; örnek oyun/place verisi yoktur.
- `EditorState` ve ekran argümanları `didChangeDependencies` içinde çözülür (Flutter'da `initState` içinde `ModalRoute.of` çağrısı hata verir).
- OAuth callback'i iki modu da işler (`?session=` veya `?code=&state=`).
- WebSocket (`web_socket_channel`) ile proje revizyonları canlı dinlenir.

---

## 7. Güvenlik

- Yalnızca OAuth 2.0 + PKCE; şifre/çerez yok.
- Roblox erişim/yenileme anahtarları ve BYOK API anahtarı PostgreSQL'de AES-256-GCM (rastgele IV + auth tag) ile şifrelenir.
- Uygulama oturumları opak rastgele belirteç; veritabanında yalnızca SHA-256 özeti tutulur, 7 gün geçerlidir, iptal edilebilir.
- State/verifier tek kullanımlık ve Redis'te kısa TTL ile tutulur.
- `projects`, `universes` ve MCP araçları kullanıcı sahipliği + OAuth kaynak/scope denetimi yapar.
- Denetim kaydı (`audit_log`) tüm MCP çağrılarını (başarılı/başarısız, süre, hedef) kaydeder; hassas argümanlar (`apiKey`, `source`, `value`, `message`, `fileBase64`) maskelenir.
- Yayınlama yalnızca açık `confirm: true` ile ve isteğe bağlı `expectedVersion` çakışma kontrolüyle çalışır.

---

## 8. Test ve CI

| İş akışı | Tetik | İçerik |
|---|---|---|
| `ci.yml` | push/PR | Backend typecheck + 19 Vitest testi + build + artefakt doğrulaması; Flutter analyze + widget testleri |
| `android.yml` | mobil değişiklikleri, tag, manuel | Release APK (universal) + AAB artefaktları |
| `ios.yml` | mobil değişiklikleri, tag, manuel | İmzasız IPA (`Payload/Runner.app`) |
| `release.yml` | `v*` etiketi | Testler + backend paketi + Android + iOS; GitHub Release'e tüm artefaktları yükler |

Yerel doğrulama:

```bash
npm run typecheck && npm test && npm run build
```

Testler gerçek bir rbx-dom `.rbxlx` fixture'ı (≈100 KB) üzerinde kayıpsız gidiş-dönüş, CFrame/renk/attribute/tag, oluşturma/silme/reparent, 3D görünüm geometrisi, Luau analiz, Open Cloud istemci yetki kuralları ve MCP kayıt/denetim davranışını kapsar.

---

## 9. Bilinen sınırlar ve yol haritası

- **Place indirme yok:** Resmî API olmadığı için Studio'dan dışa aktarım zorunludur; bu bir eksiklik değil, platform sınırıdır.
- **`.rbxl` düzenlenemez:** Yalnızca değiştirilmeden yayınlanabilir.
- **Open Cloud yayını bazı sınıfları güncellemez:** `EditableImage`, `EditableMesh`, `PartOperation`, `SurfaceAppearance`, `BaseWrap` için uyarı üretilir.
- **Terrain voxel verisi:** Yalnızca Terrain özellikleri (WaterColor, Decal vb.) okunur/yazılır; voxel ızgarası düzenlenemez.
- **3D önizleme:** BasePart'lar kutu olarak çizilir; MeshPart ağı, Terrain ve GUI render edilmez.
- **Bazı Open Cloud uçları yalnızca API anahtarıyla çalışır** (place sürüm geçmişi, DataStore vb.) — Ayarlar'dan BYOK anahtarı eklenir.
- **AI Asistan:** Harici LLM çağrısı yoktur; yerel deterministik analiz sunar.
- **CI imzalama:** Android artefaktları debug anahtarıyla imzalanır, iOS IPA imzasızdır; mağaza yayını için kendi imzalama bilgilerinizi ekleyin.
- **Yol haritası:** gerçek MeshPart içe aktarımı, çok kullanıcılı ortak düzenleme, delta tabanlı geri alma, daha geniş Luau dilbilgisi denetimi, iOS/Android mağaza imzalama.
