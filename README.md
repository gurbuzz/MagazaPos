# 🏬 MağazaPOS - Mağaza İçi Kasa & Stok Yönetim Sistemi

MağazaPOS, giyim ve tekstil mağazaları için özel olarak geliştirilmiş; **Yerel Masaüstü POS Kasa**, **Barkod/Etiket Basımı**, **Mobil Wi-Fi Stok Kontrolü** ve **Tek Tıkla Windows 11 Kurulumu** sunan bağımsız bir masaüstü yazılımıdır.

---

## 🚀 Windows 11 Kurulum ve Çalıştırma Rehberi

MağazaPOS, mağazanızdaki bilgisayarda ister sıfır kurulumla (portable), ister installer ile, ister kaynak kod üzerinden pratik bir şekilde çalıştırılabilir.

---

### Yöntem 1: Kurulumsuz Doğrudan Çalıştırma (Tavsiye Edilen - Sıfır Bağımlılık)

Mağaza bilgisayarında **Node.js, komut satırı veya harici hiçbir paket kurmadan**, tamamen bağımsız olarak çalıştırmak için en kolay yöntemdir:

1. **Dosyaları Hazırlayın:**
   * `release/MagazaPOS_Windows11_Kurulumsuz.zip` arşivini açın veya `release/win-unpacked` klasörünü mağaza bilgisayarına (örneğin `C:\MagazaPOS` veya Masaüstüne) kopyalayın.
2. **Programı Başlatın:**
   * Klasörün içerisindeki **`MağazaPOS.exe`** veya **`BASLAT.bat`** dosyasına çift tıklayın.
   * Program birkaç saniye içinde açılacaktır.
3. **Masaüstü Kısayolu Oluşturma (İsteğe Bağlı):**
   * `MağazaPOS.exe` dosyasına sağ tıklayıp **Gönder > Masaüstü (kısayol oluştur)** seçeneğini kullanarak masaüstünüze kısayol simgesi yerleştirebilirsiniz.

> [!TIP]
> Bu sürüm taşınabilirdir (portable). Flash belleğe atıp dilediğiniz Windows 10/11 bilgisayarda doğrudan çalıştırabilirsiniz.

---

### Yöntem 2: Tek Tıkla Windows Installer (.exe ile Kurulum)

Standart bir Windows programı gibi kurulum sihirbazıyla kurmak isterseniz:

1. `release/MağazaPOS Setup 1.0.0.exe` dosyasını çalıştırın.
2. Kurulum sihirbazı otomatik olarak programı `Program Files` altına yükleyecek, Başlat Menüsüne ve Masaüstüne **MağazaPOS** kısayolunu ekleyecektir.
3. Masaüstündeki simgeye tıklayarak hemen kullanmaya başlayabilirsiniz.

---

### Yöntem 3: Tek Tıkla Akıllı Kurulum ve Başlatıcı (`MagazaPosKurulum.bat`)

Yazılımı kaynak kod üzerinden kurmak, çalıştırmak ve masaüstü kısayolu oluşturmak için:

1. **Ön Koşul:** Bilgisayarda **Node.js (LTS sürümü)** kurulu olmalıdır: [nodejs.org](https://nodejs.org/)
2. **Tek Tıkla Kurun ve Başlatın:**
   * Proje ana klasöründeki **`MagazaPosKurulum.bat`** dosyasına çift tıklayın.
   * **İlk Çalıştırmada:** Sistem eksikleri algılar; bağımlılıkları (`npm install`), veritabanı şemasını ve örnek ürünleri otomatik yükler, ardından **Windows Masaüstünüze logolu "MagazaPOS" kısayolunu ekler**.
   * **Sonraki Günlerde:** İster `MagazaPosKurulum.bat` dosyasından, ister doğrudan masaüstünüzdeki **MagazaPOS** simgesine tıklayarak kasayı 2-3 saniyede açabilirsiniz. Klasör içine girmenize dahi gerek kalmaz!

---

## Linux'ta Geliştirme

Geliştirme ortamını `npm run dev` ile başlatın. Linux'ta editör ve diğer projelerle paylaşılan inotify izleyici sınırının dolması (`ENOSPC: System limit for number of file watchers reached`) başlangıcı engellemesin diye Vite ve Electron derlemeleri dosyaları 750 ms aralıklarla kontrol eder. Derleme çıktıları, kurulum paketleri ve yerel veri dosyaları izlemenin dışındadır. Bu ayar paketlenmiş uygulamanın performansını etkilemez.

## 🛡️ Windows 11 İpuçları ve Sorun Giderme

### 1. Microsoft Defender SmartScreen Uyarısı
İmzalanmamış yerel masaüstü uygulamalarında Windows 11 ilk açılışta mavi renkli **"Windows kişisel bilgisayarınızı korudu"** uyarısı verebilir:
* Çözüm: Penceredeki **"Ek bilgi" (More info)** bağlantısına tıklayın, ardından altta çıkan **"Yine de çalıştır" (Run anyway)** butonuna basın. Bu işlem yalnızca ilk çalıştırmada bir defa sorulur.

### 2. Windows Güvenlik Duvarı (Firewall) İzni
Program ilk açıldığında yerel ağ sunucusu (mobil barkod ve stok erişimi) için Windows Güvenlik Duvarı onay penceresi açabilir:
* Çözüm: **"Özel ağlar" (Ev veya iş yeri ağı)** seçeneğini işaretleyip **"Erişime izin ver"** butonuna tıklayın. Böylece aynı Wi-Fi'deki telefon ve tabletler kasaya bağlanabilir.

### 3. Varsayılan Yönetici PIN Kodu
* Sistem güvenlik kilidi ve admin ayarları için varsayılan PIN: **`1234`**
* PIN kodunu programın sağ üst köşesindeki ayarlar menüsünden dilediğiniz zaman değiştirebilirsiniz.

---

## 📱 Yerel Ağ Mobil Barkod ve Stok Terminali

Mağaza içindeki telefon veya tableti el terminali olarak kullanabilirsiniz:

1. Telefon/tabletinizi kasa bilgisayarı ile **aynı Wi-Fi ağına** bağlayın.
2. MağazaPOS üst menüsündeki **Mobil / Wi-Fi** simgesine tıklayın ve ekranda beliren **QR Kodu** telefonunuzun kamerasıyla okutun (veya tarayıcıya `http://<KASA-IP>:3001` adresini yazın).
3. Telefonunuzun kamerasını kullanarak ürün barkodlarını okutabilir, reyon veya depodaki anlık stok miktarını, renk/beden varyantlarını görüntüleyebilirsiniz.

---

## 🖨️ Donanım & Çevre Birimleri Desteği

* **Barkod Okuyucu:** USB veya kablosuz tüm standart HID klavye modundaki barkod okuyucular ile tak-çalıştır uyumludur. Herhangi bir sürücüye ihtiyaç duymaz.
* **Termal Fiş ve Etiket Yazıcıları:** ESC/POS uyumlu 58mm / 80mm fiş yazıcıları ve Xprinter / Argox gibi termal etiket yazıcıları doğrudan desteklenir. Ayarlar menüsünden sessiz yazdırma (Silent Print) ve varsayılan cihaz seçimi yapılabilir.
* **Veri Yedekleme (Offline-First):** Veriler tamamen yerel `prisma/dev.db` SQLite veritabanında saklanır; internet kesintilerinden etkilenmez. Düzenli yedek için `prisma/dev.db` dosyasını harici bir diske veya buluta kopyalamanız yeterlidir.

---

## 🔑 Cihaz Lisanslama ve Kopyalama Koruması (Hardware-Lock)

MağazaPOS, yazılımın izinsiz kopyalanıp başka bilgisayarlarda çalıştırılmasını engellemek için **Donanım Kilidi (Machine ID)** sistemine sahiptir.

### 1. Sistem Nasıl Çalışır?
1. **Cihaz Kimliği:** Program bir bilgisayara kurulduğunda, o bilgisayarın donanım kimliğini (Windows MachineGuid / UUID) okur ve ekranda benzersiz bir **Cihaz Kodu** (örneğin: `MPOS-8F2B-91AC`) göstererek kilitlenir.
2. **Kod İletimi:** Müşteri ekrandaki bu kodu (tek tıkla kopyalayarak) size WhatsApp veya SMS ile gönderir.
3. **Şifre Üretimi:** Siz aşağıdaki komutla bu cihaza özel **6 haneli aktivasyon şifresini** üretip müşteriye iletirsiniz.
4. **Kalıcı Kilit:** Şifre bir kez girildikten sonra program o cihaza kalıcı olarak lisanslanır ve bir daha şifre sormaz.

### 2. Klasör Başka Bilgisayara Kopyalanırsa Ne Olur?
Eğer dükkan sahibi veya herhangi biri program klasörünü bir flash belleğe alıp başka bir bilgisayara yapıştırırsa:
* Yeni bilgisayarın donanım kimliği farklı olacağı için sistem **otomatik olarak kilitlenir**.
* Yeni bilgisayarın Cihaz Kodunu gösterir ve sizden yeni aktivasyon şifresi almadan program kesinlikle açılmaz.

### 3. Geliştirici Şifreyi Nasıl Üretir?
Gelecekte tüm sohbet geçmişi veya bağlam kaybolsa bile, siz veya herhangi bir yapay zeka asistanı doğrudan bu projeyi analiz ederek tek bir komutla şifre üretebilir:

```bash
# Terminalden cihaz kodunu yazarak şifre üretme:
npm run lisans <CIHAZ_KODU>

# Örnek Kullanım:
npm run lisans MPOS-8F2B-91AC
```

**Çıktı Örneği:**
```text
============================================================
  🔑 MağazaPOS Cihaz Lisans & Aktivasyon Şifresi
============================================================
  🖥️  Cihaz Kodu       : MPOS-8F2B-91AC
  ⭐  Aktivasyon Şifresi: 473359
============================================================
```

Müşteriye bu 6 haneli şifreyi vermeniz yeterlidir.

> [!NOTE]
> `scripts/lisans-uret.js` aracı geliştirici ortamında yer alır; müşteriye dağıtılan derlenmiş `.exe` veya `win-unpacked` paketlerine bu script dahil edilmez.

---

## Satış Ekranı

Ana ekran barkod girişi, geniş sepet ve satış özeti üzerine kuruludur. Açılışta, pencereye dönüldüğünde veya belirli aralıklarla tüm ürün kataloğu yüklenmez. **Ürün ara** penceresi yalnızca en az iki karakter yazıldığında sorgu gönderir; en fazla 30 varyant getirir. Barkod okutma, sepet adedi, kampanya, müşteri, değişim, özel toplam ve ödeme işlemleri korunur.

Sepet sekmeleri üst satırda yer alır; **Beklet ve yeni sepet**, **Ürün ara** düğmesinin yanındadır. Kasiyer, müşteri ve kampanya alanları daha kompakt tutulurken toplam tutar büyük gösterilir. Değişim ve iade fiş araması, tarih ve son satış sayısı sınırı olmadan tüm geçmişte çalışır; barkoddaki tire, alt çizgi, yıldız ve boşluk farklılıklarını eşleştirir. Kısmi numara birden fazla fişle eşleşirse tam fiş numarası istenir.

**Beklet ve yeni sepet**, mevcut müşterinin sepetini saklayıp sonraki müşteri için boş sepet açar. Üstteki **Sepet** sekmelerinden müşteriler arasında geçilebilir; her sepet kendi ürünlerini, adetlerini, müşterisini, kasiyerini, kampanyasını, özel toplamını ve değişim bilgisini korur. Aynı anda en fazla 10 sepet açık tutulur. Sepet adları **1–10** arasında kalır; kapanan sepetin numarası yeniden kullanılabilir, diğer açık sepetlerin numarası değişmez. Tüm sepetler kapandığında boş **Sepet 1** açılır. Önceden kaydedilmiş yüksek numaralı sepetler, ürünleri ve kimlikleri korunarak boş numaralara taşınır. Her sekmede o sepetin kasiyeri görünür; sağdaki **Kasiyer** seçimi yalnızca açık sepete uygulanır. Müşteri ekranı aktif sepetin ürünlerini ve toplamını takip eder; boş sepete geçildiğinde önceki müşterinin ürünleri ekrandan kalkar. Sepeti kapatırken dolu sepetler için silme onayı istenir. Ödeme tamamlandığında yalnızca ödenen sepet kapanır; sıradaki bekleyen sepet açılır.

Sepetler bu cihazdaki uygulama depolamasında tutulur ve uygulama yeniden açılınca geri gelir. Bekleyen sepet stok ayırmaz, stok düşmez, ciro veya prim oluşturmaz; satış anında sunucu mevcut stok ve değişim uygunluğunu yeniden denetler. Geçiş sırasında satış/ürün sorgusu yapılmaz. Seri barkod okutmalarında yerel kayıtlar 250 ms gecikmeyle birleştirilir; sepet geçişi ve ödeme sonrası kayıt hemen güncellenir. Müşteri ekranına yalnızca aktif sepet gönderilir. Sonucu belirsiz hediye çeki ödemesi çözülene kadar sepet geçişi kilitlenir. Doğrulama: `npm run test:carts`.

## Kasiyer Satışları ve Primler

1. Yönetici PIN'iyle **Ayarlar → Personel ve Prim** ekranından personelin adını, soyadını ve prim oranını ekleyin.
2. Satış ekranının sağındaki **Kasiyer** listesinden satışın sahibini seçin. Personel tanımlandıktan sonra aktif kasiyer seçilmeden satış tamamlanamaz. Seçilen ad soyad satışa kaydedilir ve fişte kullanılır; eski fişi tekrar yazdırmak kayıtlı adı korur.
3. **Ciro & Satış Raporları → Personel Satışları ve Primler** bölümünden bugün, bu ay, belirli ay veya en fazla 366 günlük özel tarih aralığını görüntüleyin. **Günlük Döküm** ve **Dönem Toplamı** aynı kayıtların toplamını gösterir.

Prim, KDV dahil indirim sonrası ürün bedeli üzerinden hesaplanır. Personel kaydından önceki satışların oranı %0'dır. Oran değişiklikleri kayıt anından sonraki satışlara uygulanır; geçmiş oranlar değişmez. İade, işlemin yapıldığı Türkiye gününde ilk satışın sahibinden ve ilk satışın oranıyla düşülür. Parçalı iadelerde toplam prim kesintisi kuruşuna kadar korunur. Negatif günlük/aylık prim mümkündür.

Değişimde eski ürün bedeli ilk kasiyerden düşülür; yeni fişin ürün bedeli (değişim kredisi dahil) yeni kasiyere yazılır. Böylece değişim kredisi iki kez prim üretmez. Hediye çeki oluşturma prim dışıdır; çekle yapılan ürün satışı dahildir. Belirsiz eski iade/değişim kayıtlarının inceleme bilgisi API verisinde korunur.

Veritabanı şeması değiştirilmez; mevcut `Sale.cashierName`, satış ve iade kayıtları kullanılır. Personel ve tarihli prim oranları uygulamanın kalıcı kullanıcı verileri altındaki `data/cashiers.json` dosyasında tutulur. Personel adı ve prim oranı aynı satırdan düzenlenebilir. Ad değişiklikleri önceki adlarla eşleştirilir; raporlar güncel ad altında birleşirken eski fişlerin kayıtlı adı değişmez. **Sil**, personeli yönetim listesinden ve kasiyer seçiminden kaldırır; geçmiş satış, iade ve prim oranlarını korur. Önceden kullanılan adlar başka bir personele atanamaz. Dosyanın önceki sürümü ayar değişikliklerinde otomatik olarak `.bak` uzantısıyla korunur.

Rapor yalnızca açıldığında veya dönem yenilendiğinde tek bir salt okunur SQL sorgusuyla günlük toplamları hesaplar. Satış/ürün satırları arayüze taşınmaz ve rapor hesaplaması satış tamamlama yolunda çalışmaz. İzole doğrulama: `npm run test:cashiers` (tarihli oranlar, iadeler, değişim, fişler, yetkilendirme, şema korunumu ve 50.000 satış ölçümü).

## 💻 Özet Özellikler
- **Masaüstü Uygulaması (.exe):** Electron.js ve yerel gömülü SQLite veritabanı ile Windows 11 bilgisayarında bağımsız masaüstü ikonu ile çalışma.
- **Tek Tıkla Windows Installer (.exe):** NSIS otomatik kurulum paketi (`release/MağazaPOS Setup 1.0.0.exe`).
- **Kurulumsuz Taşınabilir Sürüm (Portable):** Kurulum gerektirmeyen hazır paket (`release/win-unpacked`).
- **Yerel Ağ Mobil Erişimi:** Gömülü Node.js web sunucusu ile Wi-Fi üzerinden telefon/tablet ile depodaki stokları anlık sorgulama ve mobil kamera ile barkod tarama.
- **Gelişmiş Varyant Yönetimi:** Renk ve beden kombinasyonları için JSON veri yapısı desteği.
- **Toplu Excel İçe / Dışa Aktarım:** Excel şablonu ile binlerce ürünü tek tıkla yükleme veya dışa aktarma.
- **İade ve Değişim Yönetimi:** Sıfır farkla değişim ve fiş/barkod ile müşteri kaydı gerektirmeyen anonim iade desteği.
- **Hızlı Mal Kabul:** Barkod okutarak hızlı stok girişi yapabilme.
- **Z Raporu & Satış Geçmişi:** Nakit ve Kredi Kartı ciroları, geçmiş fiş detayları inceleme.

---

## 🛠️ Teknolojiler
- **Masaüstü & UI:** Electron.js, React 18, Vite, Tailwind CSS, Zustand, Lucide React.
- **Veritabanı:** Gömülü SQLite & Prisma ORM (`prisma/dev.db`).
- **Backend Servisleri:** Node.js Express.
