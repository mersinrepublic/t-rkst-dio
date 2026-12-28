# TÜRK STÜDİO — Sınırlar ve dürüst durum raporu

Bu belge, platformun **yapamadıklarını** ve nedenlerini açıkça listeler. Hiçbir sınır sahte veriyle gizlenmez; ilgili işlemler açık hata koduyla reddedilir veya uyarıyla işaretlenir.

## 1. Roblox resmî API sınırları

| Konu | Durum | Açıklama |
|---|---|---|
| Mevcut Place dosyasını indirme | ⛔ Mümkün değil | Roblox üçüncü taraf uygulamalara Place içeriğini indirme izni vermez. Kullanıcı Roblox Studio'dan (Yetkili Yayıncı olarak) `.rbxlx` dışa aktarır ve uygulamaya içe aktarır. |
| Studio bulut içi canlı düzenleme | ⛔ Mümkün değil | Place ağacını doğrudan Studio oturumu üzerinden düzenleyen resmî bir API yoktur. İlgili MCP araçları `UNSUPPORTED_BY_ROBLOX_API` (HTTP 422) döner. |
| Resmî Marketplace / Toolbox taraması | ⛔ Yok | Roblox varlık arama API'si üçüncü taraflara açık değildir. Toolbox modülü yalnızca kullanıcının kendi erişebildiği gerçek varlık kimliklerini ve yerel belge içi varlıkları listeler; sahte mağaza içeriği üretmez. |
| Yalnızca API anahtarıyla çalışan uçlar | ⚠️ BYOK gerekir | Place sürüm geçmişi, katkıcılar, DataStore uçları gibi uçlar OAuth 2.0'ı kabul etmez. Kullanıcı kendi Open Cloud API anahtarını Ayarlar'dan ekler (AES-256-GCM ile şifreli saklanır). |
| OAuth kapsamı | ⚠️ Kullanıcı onayına bağlı | Roblox OAuth uygulamasına kaydedilen kapsamlar ve kullanıcının onay ekranında verdiği izinler geçerlidir. Eksik kapsam `INSUFFICIENT_SCOPE` (403) döner. |

## 2. Place dosyası biçimleri

- **`.rbxlx` (XML):** Tamamen düzenlenebilir. Kayıpsız ayrıştırıcı dokunulmayan her baytı korur.
- **`.rbxl` (ikili):** Yalnızca **değiştirilmeden** yayınlanabilir (passthrough). İkili biçim düzenlenemez; düzenleme araçları `UNSUPPORTED_FORMAT` (415) döner.
- **Boyut:** 20 MB üstü dosyalar Roblox'un varlık yükleme sınırı nedeniyle reddedilir (`MAX_PLACE_FILE_BYTES`).
- **Open Cloud yayınının güncellemediği sınıflar:** `EditableImage`, `EditableMesh`, `PartOperation`, `SurfaceAppearance`, `BaseWrap` gibi sınıflar için `publishWarnings` uyarı üretir; bu bilgiler yayınlanan Place'te korunmayabilir.
- **Özellik kapsamı:** `properties.ts` yaygın Roblox özellik türlerini okur/yazar. Bilinmeyen özel serileştirmeler düzenlenmeden korunur ancak editörde düzenlenebilir alan olarak gösterilmez.

## 3. Editör ve önizleme yetenekleri

- **Terrain:** Yalnızca Terrain özellikleri (WaterColor, Decal, Materyal renkleri vb.) okunur/yazılır. Voxel ızgarası (arazi şekillendirme) düzenlenemez.
- **3D Stüdyo:** `explorer.get_viewport` ile okunan gerçek BasePart'lar **kutu geometrisi** olarak perspektif çizilir. MeshPart özel ağı, eğimli Wedge geometrisi, Terrain, SkyBox, parçacık efektleri, GUI ve ışık gölgeleri render edilmez. 1500'den fazla parçada ilk 1500'ü çizilir (`truncated: true`).
- **Animasyon:** Mevcut `Animation`/`AnimationController`/`KeyframeSequence` örnekleri okunur, özellikleri düzenlenir; yeni iskelet/animasyon klibi oluşturma veya zaman çizelgesi oynatma yoktur.
- **UI:** Mevcut `ScreenGui`/`Frame`/`TextLabel` vb. örnekleri listelenir ve özellikleri düzenlenir; görsel sürükle-bırak arayüz tasarımcısı yoktur.
- **Luau:** Statik analiz sözcüksel ve yapısal denetimler yapar (eşleşmeyen blok, kapanmamış dize, eksik `then`/`do` vb.). Tam Luau dil sunucusu veya çalışma zamanı yoktur; scriptler Roblox dışında çalıştırılamaz.
- **Geri alma:** Her değişiklik revizyon olarak saklanır ve anlık görüntülerden geri yüklenebilir; adım adım geri alma (undo/redo) yığını yoktur.
- **Gerçek zamanlı çok kullanıcılı ortak düzenleme:** WebSocket kanalı revizyon olaylarını yayınlar; eşzamanlı düzenleme çakışma çözümü (CRDT/OT) yoktur, yayınlama `expectedVersion` ile çakışmayı reddeder.

## 4. AI Asistan

- Harici bir dil modeli (LLM) çağrısı **yoktur**. `ai.*` araçları içe aktarılan gerçek belge üzerinde deterministik analiz yapar: yapı raporu, riskli Luau desenleri, kullanılmayan scriptler, özellik düzeltme önerileri, yayın riski ve script yapısal özeti.
- `ai.generate_luau_snippet` yerel şablonlar üretir; kod üretimi yaratıcı değildir ve yayın öncesi incelenmelidir.

## 5. Dağıtım ve test durumu

- **Flutter yerel derleme:** Bu geliştirme ortamında Flutter/Dart SDK kurulu değildi; mobil kod derlenerek değil, dikkatli statik incelemeyle doğrulandı. Gerçek doğrulama GitHub Actions `ci.yml` / `android.yml` / `ios.yml` iş akışlarında yapılır.
- **`android/` ve `ios/` klasörleri:** Depoda yoktur; CI `flutter create` ile üretir ve `tool/patch_platforms.py` ile `turkstudio://oauth` şemasını ekler. İlk çalıştırmada imzalama yapılandırması gerekebilir.
- **İmzalama:** Android artefaktları CI'da debug anahtarıyla imzalanır; iOS IPA **imzasızdır**. App Store / Play Store yayını için kendi imzalama bilgilerinizi eklemelisiniz.
- **Gerçek Roblox uçtan uca testi:** Otomatik testler gerçek bir `.rbxlx` fixture'ı, Luau analizcisi, Open Cloud istemci yetki kuralları ve MCP kayıt/denetim davranışını kapsar (dış ağ çağrıları sahte `fetch` ile doğrulanır). Gerçek OAuth girişi ve gerçek yayın, yalnızca kendi Roblox OAuth uygulamanızın kimlik bilgileri ve Postgres/Redis çalışır durumdayken elle doğrulanabilir.
- **PostgreSQL / Redis / Docker:** Bu ortamda kurulu değildi; compose dosyası ve şema kodu statik olarak doğrulandı, canlı çalıştırma denenmedi.
- **GitHub'a itme:** Depo yerel olarak başlatıldı; kimlik bilgisi bulunmadığından `https://github.com/mersinrepublic/t-rkst-dio` adresine push denenmedi.

## 6. Güvenlik notları

- Şifre veya `.ROBLOSECURITY` çerezi hiçbir yerde istenmez, saklanmaz, günlüğe yazılmaz.
- OAuth belirteçleri ve BYOK API anahtarı veritabanında AES-256-GCM ile şifrelidir; `TOKEN_ENCRYPTION_KEY` yalnızca ortam değişkeninden okunur. Anahtar kaybolursa mevcut belirteçler çözülemez ve kullanıcıların yeniden bağlanması gerekir.
- Uygulama oturumları opak belirteçtir; veritabanında yalnızca SHA-256 özeti bulunur.
- Place içeriği yalnızca sahibi olan kullanıcıya açılır; OAuth ile erişilen universe'ler `assertUniverseAccess` ile doğrulanır.
- BYOK API anahtarı ve Roblox belirteçleri hiçbir API yanıtında geri döndürülmez.

## 7. Yol haritası (henüz yapılmayanlar)

- Gerçek MeshPart geometrisi ve Terrain voksel görüntüleme
- Çok kullanıcılı ortak düzenleme (CRDT) ve adım adım geri alma
- Tam Luau sözdizimi/dil sunucusu denetimi
- Mağaza imzalama ve otomatik sürüm yükleme (Play Console / App Store Connect)
- İsteğe bağlı, kullanıcı anahtarıyla çalışan harici LLM entegrasyonu
