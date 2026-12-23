# MotoNav — geliştirici ve yapay zekâ rehberi

Bu depo, sahibinin kendi motosikleti için kullandığı navigasyon uygulamasıdır. Uygulama
iPhone'da Safari üzerinden "Ana Ekrana Ekle" ile kurulan bir web uygulamasıdır (PWA) ve
GitHub Pages'te yayınlanır: https://lurtzz34.github.io/motonav/

Bu projede birden fazla yapay zekâ asistanı (Claude ve ChatGPT/Codex) sırayla çalışır.
Aşağıdaki kurallar ikisi için de geçerlidir.

## Çalışma kuralları

1. **İşe başlamadan önce depodaki en güncel hali al** (`git pull`). Başka bir asistan
   kodu sen son baktığından beri değiştirmiş olabilir. Eski bir kopyanın üzerine yazma.
2. **Her güncellemede sürümü artır.** Sürüm iki yerde yazılı ve ikisi aynı olmalı:
   - `index.html` içinde `const VERSION = 'x.y.z';`
   - `sw.js` içinde `const VERSION = 'x.y.z';`
   `sw.js` sürümü değişmezse telefon yeni sürümü indirmez.
3. **`WHATS_NEW` metnini güncelle** (`index.html`, sona yakın). Uygulama açılışta bunu
   kullanıcıya gösterir.
4. **Commit mesajını Türkçe ve açıklayıcı yaz**: sürüm numarası, yapılan değişiklikler ve
   düzeltilen hatalar.
5. **Mevcut özellikleri silme veya sadeleştirme**, açıkça istenmedikçe.
6. Arayüz dili **Türkçe**. Kullanıcıya görünen her metin Türkçe olmalı.
7. Kişisel veri koda veya depoya yazılmaz (e-posta, ev adresi, konum vb.). Kullanıcının
   verileri yalnızca telefonundaki `localStorage`'da durur.
8. Commit'lerde yazar olarak `Lurtzz34 <Lurtzz34@users.noreply.github.com>` kullan.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `index.html` | Uygulamanın tamamı: HTML, CSS ve JavaScript tek dosyada |
| `sw.js` | Service worker: çevrimdışı açılış, harita karo önbelleği, güncellemeler |
| `manifest.webmanifest` | Ana ekran uygulaması bilgileri |
| `icon-*.png` | Uygulama ikonları |

Derleme adımı yoktur. `main` dalına gönderilen her değişiklik birkaç dakika içinde
GitHub Pages'te yayına girer.

## Kullanılan servisler (hepsi ücretsiz, anahtar gerektirmez)

- Harita: MapLibre GL JS 4.7.1 (unpkg) + OpenFreeMap stilleri (`liberty` gündüz, `fiord` gece)
- Rota: Valhalla (`valhalla1.openstreetmap.de`), yedek olarak OSRM
- Hız sınırı / yol tipi: Valhalla `trace_attributes`
- Adres arama: Photon (komoot) + Nominatim, sonuçlar birleştirilip sıralanır
- Benzinlik, radar, köprü geometrisi: Overpass API (3 yedek sunucu)

## Kodun bölümleri (`index.html` içindeki `/* ===== ... ===== */` başlıkları)

- **GPS**: `handlePosition()` her konumda çalışır. 252 km/sa üstü sıçramalar ve çift
  konumlar elenir (`MAX_MS`). Bu filtreyi kaldırma; kaldırılırsa hız ve mesafe kayıtları bozulur.
- **routing**: `fetchRoutes()`, `costingOptions()`. Rota tipleri: `main` (ana yollar,
  varsayılan), `side` (ara sokaklar), `curvy` (virajlı). Trafik verisi bilerek kullanılmıyor.
- **tolls**: Köprü/tünel tespiti ve motosiklet ücretleri (`FACILITIES`). Osmangazi ve 1915
  köprüleri su üzerindeki çizgiyle (`WATER_LINES`), Boğaz geçişleri `BOSPHORUS` çizgisiyle
  tespit edilir. Kullanıcı ücretleri Ayarlar'dan değiştirebilir (`settings.fees`).
- **speed limits**: Karayolları Trafik Yönetmeliği Md. 100'e göre motosiklet sınırları (`MOTO_RULES`).
- **radars, parking, fuel, maintenance, statistics, GPX, backup, menu**: Menü altındaki özellikler.
- **navigation**: `startNav()`, `updateNav()`, `reroute()`, `arrive()`, `stopNav()`.

## Telefonda saklanan veriler (`localStorage`, `mn_` önekiyle)

`settings`, `favs`, `recent`, `trips` (son 25 sürüş, izleriyle), `tripStats` (tüm
sürüşlerin özeti), `odo`, `fuel`, `maint`, `gpx`, `park`, `activeNav`, `lastPos`.
Bu anahtarların yapısını değiştirirsen eski veriyi dönüştüren bir geçiş kodu ekle
(örnek: `repairRides()`), yoksa kullanıcının kayıtları kaybolur.

## Test

Değişiklikten sonra en azından JavaScript'in sözdizimini kontrol et:

```bash
sed -n '/<script>$/,/<\/script>/p' index.html | sed '1d;$d' > /tmp/app.js && node --check /tmp/app.js
node --check sw.js
```

Mümkünse demo sürüşle dene: bir adres seç, önizlemede **Demo**'ya bas.
