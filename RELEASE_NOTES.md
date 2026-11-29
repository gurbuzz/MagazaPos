1.0.8 — Çoklu sepet, personel satışları ve prim takibi

- Kasa ekranı barkod, geniş sepet ve satış özeti odaklı yenilendi. Ürün kataloğu otomatik yüklenmez; Ürün ara penceresi gerektiğinde sınırlı sonuç getirir.
- Beklet ve yeni sepet ile en fazla 10 müşteri ayrı sepetlerde bekletilebilir. Sepet numaraları 1–10 arasında yeniden kullanılır; her sepetin ürünleri, müşterisi, kasiyeri, indirimi ve değişim bilgisi korunur.
- Müşteri ekranı aktif sepeti takip eder. Boş sepete geçildiğinde önceki müşterinin ürünleri kaldırılır.
- Ayarlar → Personel ve Prim bölümüne personel ekleme, ad soyad düzenleme, prim oranı ve listeden kaldırma eklendi. Geçmiş satışlar ve tarihli oranlar korunur.
- Ciro & Raporlar bölümünde kasiyer bazında günlük ve aylık net satış ve prim raporları eklendi. İade ve değişimler ilgili personelin hesabına yansıtılır; eski fişler kayıtlı kasiyer adını korur.
- Ayarlar penceresi genişletildi; gereksiz açıklama ve kontroller sadeleştirildi.
- Hediye çeki kullanılan parçalı ödemelerde kalan nakit hesabı düzeltildi. Stok modunda vade farkı ve değişim bilgileri satışa eksiksiz gönderilir.
- Barkod sorgusu tamamlanmadan ödeme başlatılması, ödeme sürerken sepetin değiştirilmesi ve bekleyen sepet veya çek işlemi varken güncelleme kurulması engellendi.
- Linux geliştirme ortamındaki dosya izleyici sınırı için geliştirme ayarları düzenlendi; Windows paketinde bu izleme ayarları kullanılmaz.

Bu sürüm veritabanı şemasını değiştirmez. Personel ve prim geçmişi uygulamanın kalıcı kullanıcı verileri altındaki data/cashiers.json dosyasında, açık sepetler cihazdaki uygulama depolamasında tutulur. Bu kullanıcı verilerini silmeyin. Bekleyen sepet stok ayırmaz ve ödeme tamamlanana kadar ciro veya prim oluşturmaz.

Güncellemek için Ayarlar → Güncelleme → Güncellemeleri Kontrol Et → Güncellemeyi İndir yolunu izleyin. Açık ve bekleyen işlemleri tamamladıktan sonra Yedekle ve Kur seçilir. Windows yönetici izni isteyebilir. Kurulumdan sonra kurulu sürümün 1.0.8 olduğunu doğrulayın.

Manuel kurulum için Assets bölümündeki MagazaPOS-Setup-1.0.8.exe dosyasını mevcut kurulumun üzerine kurun. Source code ZIP dosyası kurulum paketi değildir. Kullanıcı verileri klasörünü silmeyin ve eski bir DB yedeğini yeniden yüklemeyin.
