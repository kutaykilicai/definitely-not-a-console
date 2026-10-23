# Değişiklikler

## 1.5.2

- PS5 açılış introsu isteğe bağlı olarak videodan değil, canlı çizimden oynar: WebGL ile ekranın kendi çözünürlüğünde (4K dahil, 60 kare/sn) hesaplanır, video sıkıştırmasından gelen kalıntılar, bloklaşma ve ölçekleme bulanıklığı kalmaz. Işık, toz ve parıltılar, düğme ve halkalar ile iki yazı satırı koddan çizilir; ses senin ses dosyandır, değiştirilmeden çalınır ve görüntüye saat verir.
- Ayarlar > Intro Kalitesi: ekran çözünürlüğü ya da 3840x2160 çizip küçültme (kare süresi yetmezse kendiliğinden ekran çözünürlüğüne döner).
- WebGL açılamazsa ya da ses dosyası eksikse eski video yolu (video yoksa çizilen intro) devreye girer.

## 1.5.1

- Xbox düğmesine tek basış menüyü açar ya da öne getirir; oyun kapanmaz, arkada çalışmaya devam eder.
- Share düğmesi masaüstünü gösterir, oyun açık kalır.
- Menüyü kapattıktan sonra kumanda yeniden bağlanırsa menü 10 saniye boyunca kendiliğinden açılmaz.
- Üç menü de tek bir tema müziği oynatıcısını kullanır; menü değişince önceki oyunun müziği susar. Xbox 360 ve Switch menülerinde de seçili oyunun müziği çalar.
- Switch oyunlarının simgesi, NSP ya da XCI dosyasından Eden'in anahtarlarıyla çıkarılır ve Eden simgesi yerine oyunun kendi resmi görünür.
- Oyun açıldıktan sonraki ilk saniyelerde odak üç kereye kadar yeniden denenir, böylece kumanda oyunda çalışır. Başlatma ve odak kaydı `logs\launch.log` dosyasına yazılır.
- Veri klasörü taşıma ve yeniden bağlama düzeltmeleri.

## 1.5.0

- Ad Definitely Not PS5 Menu'den Definitely Not a Console'a değişti. Oyun listesi, ayarlar ve oynama süreleri ilk açılışta kendiliğinden taşınır.
- Üçüncü menü olarak Nintendo Switch HOME menüsü ve Eden şablonu.
- Kumanda bağlanınca menü kendiliğinden açılır (`dnac-padwatch.exe`); kurulum bu yardımcıyı durdurur, kaldırma başlangıç kaydını siler.
- Oynama istatistikleri, "Devam et" kartı, oturum özeti ve kablosuz kumanda pil göstergesi.
- Seçili oyunun kendi müziği ve resmi.
- PC portları için güncelleme takibi: tam yedek, tek tuşla güncelle ve geri al.
- Konsol modu.
