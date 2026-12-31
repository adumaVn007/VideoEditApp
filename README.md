# VideoEditApp · 0.3 cho Windows x64

Dựng một video theo từng đoạn, dịch lời thoại, lồng tiếng và theo dõi video cùng chủ đề. Ứng dụng chạy bằng Python trên máy và mở cửa sổ Microsoft Edge ở chế độ ứng dụng. Nếu không tìm thấy Edge, chương trình mở trình duyệt mặc định.

## Phiên bản 0.3 — xử lý hình, âm thanh và công việc hàng loạt

Bản cập nhật giữ nguyên timeline, giao diện riêng của VideoEditApp, thư mục dữ liệu và khả năng đọc bản lưu cũ (thuộc tính `effects` là tùy chọn).

| Công cụ | PC | Web |
| --- | --- | --- |
| Tỷ lệ 16:9, 9:16, 4:3, 1:1; zoom, tâm cắt, lật ngang; HD/FHD/2K | Có | Có (WebM thử nghiệm) |
| Phụ đề: font, cỡ, màu, viền, nền, căn vị trí; xuất SRT gốc hoặc bản dịch | Có | Có |
| Vùng che: pixel hóa, làm mờ hoặc che màu; chỉ áp dụng khi có câu; vẽ trên preview | Có | Có |
| OCR gợi ý vùng phụ đề gốc | Tesseract cục bộ | Không |
| Logo PNG/JPEG/WebP (tối đa 6); chữ đứng yên, chạy ngang, di chuyển chéo | Có | Có |
| Nhạc nền, âm lượng, lặp đến hết bản dựng | Có | Có |
| WAV lời đọc theo timeline / TTS độc lập từ text hoặc SRT | Piper hoặc bản thu | Không |
| Ghép 2–20 video thành nguồn mới, sắp thứ tự | FFmpeg | Không |
| Xuất hàng loạt bản lưu, hủy và xem kết quả từng bản | Có | Không |
| Tải ảnh/video bằng URL tệp HTTPS | Ảnh 32 MiB, video 2 GiB | Ảnh 32 MiB, video 256 MiB; nguồn cho phép CORS |
| Tải album ảnh/video Instagram công khai, Reel, link chia sẻ | Có, tùy dữ liệu công khai | Qua backend Render sau khi kết nối |

**Hiệu ứng:** nhập video và mở tab Hiệu ứng bên phải. Tọa độ X/Y và kích thước vùng/logo tính theo phần trăm **khung xuất sau cắt khung và lật**, không phải khung video gốc. Có thể thêm tối đa 6 vùng che và 6 logo. Đặt khung/tỷ lệ trước khi vẽ; nếu đổi tỷ lệ sau đó nên kiểm tra lại vùng. Nút đặt lại có thể hoàn tác. Màu và cỡ chữ phụ đề của bản xem trước Canvas và bản xuất FFmpeg/libass dùng chung thông số; do khác engine/font cài đặt nên nét, xuống dòng, viền và vùng làm mờ có thể hơi khác. Hãy kiểm tra bản xuất cuối cùng. Chèn chữ chuyển động là chuyển động đơn giản, không phải hiệu ứng dựng phim keyframe.

**OCR:** cài Tesseract trên PC, đưa chương trình vào PATH và cài bộ traineddata ngôn ngữ tương ứng (eng, vie, chi_sim, chi_tra, jpn hoặc kor). Chức năng lấy 7 khung trong đoạn giữ lại, tìm chữ phía dưới, đề xuất một vùng. Không tự thay đổi video hoặc tạo lời thoại từ OCR; kiểm tra và xác nhận vùng rồi chỉnh lại nếu cần. Chỉ hiệu ứng che/xử lý hình, không khôi phục hình bị phụ đề che.

**Âm thanh:** chọn nhạc nền từ tệp có quyền sử dụng, chỉnh âm lượng và chế độ lặp. Chọn lồng tiếng, gắn bản thu hoặc giọng Piper rồi xuất WAV (chỉ lời đọc, không trộn tiếng gốc/nhạc). Công cụ TTS độc lập chấp nhận văn bản với thời lượng đặt trước hoặc SRT có mốc thời gian, tối đa 1 giờ, tối đa 2000 câu. Chạy SETUP-AI.cmd trước khi dùng Piper; không cần video. Không tạo giọng clone hoặc gửi mẫu giọng ra bên ngoài.

**Ghép video:** nhập nhiều video và sắp thứ tự; tạo một nguồn mới H.264 30 fps với khung của video đầu, thêm viền đen nếu khác tỷ lệ và tiếng im lặng nếu thiếu âm thanh. Các nguồn cũ không đổi. Khi cần giữ chính xác tốc độ khung hình gốc hoặc HDR, không dùng chế độ ghép này. **Xuất hàng loạt:** chọn các bản đã lưu, xuất từng MP4 lần lượt, có hủy và danh sách thành công/lỗi.

**Tải tệp từ URL:** chấp nhận URL trực tiếp trả về JPG, PNG, WebP hoặc video HTTPS công khai (MP4/MOV, WebM/MKV, AVI, FLV). Bản PC lưu nguyên tệp vào thư mục riêng trong Exports; chọn Lưu để tải về thiết bị hoặc Mở để dựng (video). Bản web tải khi máy chủ nguồn cho phép CORS và trình duyệt đọc được định dạng; bấm Lưu tệp để lưu qua trình duyệt. Không tải qua trang xem, không dùng tài khoản/cookie, không vượt hạn chế hay DRM. Chỉ dùng nội dung có quyền sử dụng. Chưa tích hợp tự đăng YouTube (cần OAuth và quyền tài khoản) hoặc clone giọng thực (cần lựa chọn mô hình, kiểm tra giấy phép và mẫu giọng có sự đồng ý). Hộp kết nối AI/API hiển thị hướng dẫn thiết lập hiện có và link YouTube Studio, không lưu khóa bí mật hay tự đăng.

## Sử dụng trên web

Mở [VideoEditApp Web](https://adumavn007.github.io/VideoEditApp/) trong Chrome hoặc Edge. GitHub Pages chỉ cung cấp giao diện tĩnh, không chạy Python/FFmpeg hay mô hình AI trên máy chủ.

- Không cần cài đặt: nhập video từ thiết bị, xem trước, tua/tách/xóa đoạn, cắt đuôi thủ công, hoàn tác/làm lại, chỉnh phụ đề, nhập và xuất SRT.
- Lưu bản dựng và bản sao video bằng IndexedDB, riêng cho trình duyệt và địa chỉ web đang dùng. Không gửi video lên GitHub. Xóa dữ liệu trang hoặc dùng chế độ riêng tư có thể làm mất bản lưu; giữ video nguồn riêng. Bản web không chia sẻ kho dữ liệu với bản PC.
- Xuất WebM thử nghiệm bằng MediaRecorder (30 fps, tối đa 10 phút, khoảng 4K). Tốc độ theo thời gian thực, giữ tab hiển thị. Đây không phải xuất chính xác từng khung hình: cần xem lại ranh giới cắt, phụ đề và âm thanh; trình duyệt quyết định codec. Để xuất MP4 và xử lý chuyên sâu dùng bản PC.
- Nhận diện Whisper, dịch Ollama, lồng tiếng Piper/bản thu, OCR, WAV, TTS độc lập, ghép video, xuất hàng loạt, nhận diện đuôi TikTok tự động, Video hot 6 giờ vẫn cần bản PC. Tải URL tệp trực tiếp hoạt động khi nguồn cho phép CORS; tải link bài Instagram cần backend Render đã triển khai. Không có máy chủ AI công cộng.

## Bắt đầu

1. Giải nén toàn bộ gói vào thư mục có quyền ghi, ví dụ `D:\VideoEditApp`. Đọc các tệp lệnh trước khi chạy. Nếu Windows đánh dấu tệp tải từ Internet, kiểm tra nguồn và chữ ký phần mềm tải về. Chỉ sau khi xác minh gói, dùng Properties → Unblock của ZIP nếu cần rồi giải nén lại. Giữ nguyên chính sách bảo mật của máy do tổ chức quản lý.
2. Mở **START.cmd**. Lần đầu cần Internet. Trình khởi chạy tìm Python 3.11 hoặc 3.12 x64, gọi WinGet cài Python 3.12 nếu thiếu, tạo môi trường riêng và tải imageio-ffmpeg nếu máy chưa có FFmpeg. Nếu máy thiếu WinGet, cài Python 3.12 x64 từ [python.org](https://www.python.org/downloads/windows/) kèm pip và chạy lại. Không cần quyền quản trị cho máy chủ cục bộ.
3. Giữ cửa sổ dòng lệnh mở khi dựng. Nếu giao diện chưa hiện, dùng đường dẫn 127.0.0.1 được in trong cửa sổ này. Máy chủ chỉ lắng nghe trên máy hiện tại. Sau khi đóng giao diện khoảng 5 phút và không còn tác vụ, máy chủ tự tắt. Có thể bấm Ctrl+C sau khi lưu.
4. Muốn bật nhận diện, dịch và đọc AI, chạy thêm **SETUP-AI.cmd**. Lệnh cài faster-whisper và Piper trong môi trường riêng, cài Ollama qua WinGet nếu thiếu và tải Qwen3 1.7B. Cần Internet và vài GB dung lượng trống. Lần nhận diện và lồng tiếng đầu sẽ tải thêm mô hình tương ứng. Nếu cài Ollama thất bại, mở [trang Windows của Ollama](https://ollama.com/download/windows), cài ứng dụng, mở lại rồi chạy lại SETUP-AI.cmd. Nếu thư viện AI báo lỗi DLL, kiểm tra Microsoft Visual C++ Redistributable x64. Các công cụ thủ công vẫn dùng được khi chưa cài AI.
5. Mở **Video hot**, nhập chủ đề hoặc dùng **Gợi ý từ video**, kiểm tra từ khóa, chọn nguồn và bấm **Tìm và theo dõi**. Có thể dùng **ENABLE-6H.cmd** sau bước 2 để chạy khi đóng giao diện.

## Cắt đuôi TikTok

1. Mở **Tư liệu → Nhập video** và chọn tệp TikTok đã lưu trên PC. Chọn **Cắt đuôi TikTok**.
2. Ứng dụng kiểm tra tối đa 6,5 giây cuối của đoạn cuối cùng để tìm cảnh chuyển sang nền tối có chi tiết sáng ở giữa. Đây là gợi ý, cảnh tối bình thường cũng có thể bị nhận nhầm. Nếu không có gợi ý, đặt mốc bằng thanh trượt hoặc nhập giây trong phạm vi 10 giây cuối của bản dựng.
3. So sánh **Giữ lại** với **Bỏ từ đây**. Chọn **Cắt đuôi** khi đã thấy ranh giới mong muốn. Đóng cửa sổ để bỏ qua. **Ctrl+Z** hoàn tác, **Ctrl+Y** làm lại. Có thể cắt qua nhiều đoạn đã tách.
4. Kiểm tra câu thoại cuối, lưu dự án và chọn **Xuất video**. Thao tác chỉ cắt màn hình kết, giữ nguyên tệp nguồn và không xóa logo chèn trên nội dung. Nếu đường cắt đi qua một câu, hãy sửa lại lời hoặc bản thu cho khớp.

## Tải ảnh / video Instagram

1. Trên bản PC, chọn **Tư liệu → Tải ảnh / video Instagram**. Có thể thực hiện khi chưa nhập video.
2. Trong Instagram, chọn Chia sẻ → Copy link. Dán link /p/…, /reel/…, /tv/… hoặc /share/… công khai. Nếu link chia sẻ không chuyển tới bài, mở link rồi sao chép đường dẫn bài gốc. Link tệp trực tiếp của CDN Instagram cũng được chấp nhận.
3. Bấm **Tải ảnh và video**. Ứng dụng lưu ảnh/video tương ứng với từng mục công khai trong album, giữ thứ tự và byte gốc (không upscale, không nén lại). Bấm **Lưu** từng tệp hoặc **Lưu tất cả (ZIP)** nếu có đủ dung lượng; **Mở thư mục** để xem kết quả trong Exports.
4. Nếu thiếu mục, giao diện báo số mục không tải được. Nếu chỉ có ảnh bìa và không có dữ liệu album, giao diện cảnh báo không xác nhận được toàn bộ album. Một Reel chỉ có ảnh bìa không được tính là video đã tải.

Ảnh hỗ trợ JPEG, PNG, WebP tối đa 32 MiB; video hỗ trợ tệp công khai tối đa 2 GiB mỗi video. Chọn phiên bản có độ phân giải cao nhất tìm được từ thông tin trang cung cấp; không bảo đảm bằng tệp gốc của người đăng. Link riêng tư, yêu cầu đăng nhập, bị giới hạn truy cập, DRM hoặc link hết hạn không được hỗ trợ. Không sử dụng cookie tài khoản. Chỉ tải nội dung có quyền sử dụng.

**Điện thoại (web):** GitHub Pages dùng backend riêng để đọc link bài Instagram. Khi đã triển khai backend, chọn **Tải ảnh/video Instagram**, mở **Kết nối backend** và điền địa chỉ HTTPS Render cùng mã truy cập. Dán link bài → **Tải ảnh và video** → **Lưu** từng tệp hoặc ZIP. Không cần PC bật. Mã truy cập không phải mật khẩu Instagram; chỉ lưu trong phiên tab trình duyệt. Với link tệp trực tiếp có CORS, cũng có thể dùng Tải tệp từ URL mà không cần backend. Chưa tích hợp trang xem TikTok/YouTube; dùng chức năng tải chính thức (nếu có), rồi nhập tệp hoặc URL trực tiếp được phép.

## Triển khai backend Render Free

Repo có `render.yaml` và `Dockerfile` cho **một Web Service Docker gói Free**, cài Python 3.12 và FFmpeg. Backend tách riêng khỏi app PC, không nhận URL tùy ý và không mở API timeline/bản lưu.

1. Đăng nhập Render, chọn New → Blueprint và kết nối **duy nhất** repo `adumaVn007/VideoEditApp`, branch `main`, Blueprint Path `render.yaml`.
2. Xem cấu hình, xác nhận chỉ có một Web Service **Free**, không database/ổ đĩa trả phí. Deploy Blueprint. Render tự sinh giá trị `MEDIA_ACCESS_KEY` ở Environment; không chép mã vào Git, không đưa mã tới bên thứ ba. Nếu muốn, thay bằng mã ngẫu nhiên ít nhất 24 ký tự.
3. Chờ Deploy Live; mở `https://<địa chỉ thực tế>.onrender.com/healthz` (phải trả JSON `{"ok":true,"service":"videoeditapp-media","version":1}`). Dùng URL gốc đã xác nhận và mã riêng ở mục Kết nối backend của web app. Không giả định dịch vụ tồn tại trước khi deploy thành công.
4. Thử một bài ảnh và một Reel/video công khai có quyền sử dụng. Kiểm tra số mục, mở file đã lưu trên thiết bị, thử ZIP, hủy và nhập URL sai. Tệp tồn tại tạm 10 phút, không có lưu trữ vĩnh viễn.

Giới hạn riêng của dịch vụ cloud: một tác vụ song song, tối đa ba kết quả tạm cùng lúc, tổng media 160 MiB/bài và 128 MiB/video, tối đa 4 phút/tác vụ. Tệp giữ nguyên byte, chỉ tạo ZIP nếu đủ dung lượng. Không dùng cookie, tài khoản Instagram, DRM, proxy truy cập tùy ý hoặc vượt chặn truy cập. Nếu Instagram không trả dữ liệu công khai hoặc giới hạn IP máy chủ, báo lỗi thay vì giả thành công. Render Free có thể ngủ sau 15 phút và cần khoảng một phút thức lại; quota/egress của Render vẫn áp dụng. Không thêm thẻ thanh toán hoặc nâng cấp nếu chỉ muốn miễn phí. Nếu dịch vụ quá tải hoặc hết quota, chờ quota khôi phục hoặc dùng bản PC.

Kiểm thử cục bộ: `python -m unittest -v test_cloud` chạy HTTP và subprocess thật với tư liệu FFmpeg sinh riêng, giả lập nguồn Instagram; `node test_web.js` kiểm tra adapter web với mạng giả lập. Đây không phải kiểm thử live Instagram hoặc Android.

## Quy trình dựng

- Ưu tiên MP4 H.264/AAC. Trình phát phụ thuộc codec của máy. Phiên bản này nhận một video cho mỗi dự án. Nhập video khác sẽ mở bản dựng mới. Lưu trước khi chuyển.
- Kéo vạch thời gian để tua. Để xóa giây 3 đến trước giây 5, tách tại hai mốc, chọn đoạn giữa, bấm **Xóa đoạn**. Các đoạn sau khép lại. Tách và xóa đầu hoặc cuối để cắt ngắn. Dùng Ctrl+Z, Ctrl+Y để hoàn tác và làm lại, Ctrl+S để lưu. Khi nhập văn bản, phím tắt do ô nhập xử lý.
- **Phụ đề** → **Nhận diện giọng nói** dùng Whisper base trên CPU. Có thể nhập SRT UTF-8 theo thời gian video gốc hoặc thêm câu tại vạch. Câu không được chồng nhau. Nhận diện lại hoặc nhập SRT thay danh sách câu, có thể hoàn tác.
- Chọn ngôn ngữ rồi bấm **Dịch phụ đề**. Bản dịch do Qwen chạy tại 127.0.0.1:11434 tạo theo từng câu. Hỗ trợ đích Việt, Anh, Trung, Nhật, Hàn, Pháp, Tây Ban Nha. Rà soát tên riêng, câu ngắn, ngữ cảnh và số liệu trước khi dùng. Sửa lời bên dưới từng câu. Câu chưa dịch dùng lời gốc.
- **Lồng tiếng** → chọn giọng AI Việt hoặc Anh khớp văn bản. Để dùng bản thu, bấm mic ở câu cần gắn rồi chọn tệp âm thanh. Bấm lại để gỡ. Bản thu được ưu tiên kể cả khi tắt AI. Nếu lời dài hơn khoảng trống, app tăng tốc đọc tối đa 2,5 lần. Khi vượt ngưỡng, sửa câu hoặc mốc. Nếu cắt xuyên câu, phần chữ còn lại vẫn là cả câu, cần sửa hoặc tách thủ công. Hạ tiếng gốc ảnh hưởng toàn bộ âm thanh gốc, kể cả nhạc và tiếng môi trường.
- Khung dựng phát tiếng gốc với chữ xem nhanh. **Dựng và nghe bản phối** và **Xuất video** cùng tạo MP4 mới và mở chính bản đó trong hộp xem lại. Nên kiểm tra đồng bộ tại điểm cắt, âm lượng, phụ đề và chính tả trước khi đăng. Có thể xuất SRT riêng theo thời gian bản dựng. Bỏ chọn **Gắn phụ đề vào hình** nếu không muốn chữ trên hình.
- Xuất H.264 SDR 8-bit 4:2:0, thêm tối đa 1 pixel ở cạnh lẻ. AAC 48 kHz khi có tiếng. Dùng luồng hình và tiếng đầu tiên. Với nguồn có tốc độ danh nghĩa và ước lượng giống nhau, giữ tốc độ danh nghĩa, các nguồn khác dùng timestamp VFR. Đây là quy tắc ước lượng. Với HDR, VFR phức tạp hoặc tiếng lệch gốc, cần kiểm tra lại kết quả. Nếu FFmpeg hệ thống thiếu libass hoặc libx264, cài bản đầy đủ có hai thành phần này rồi khởi động lại.
- Dữ liệu mặc định trong `%USERPROFILE%\VideoEditApp-Data`. **Media** lưu bản sao nguồn theo mã nội dung. **Projects** chứa các bản lưu JSON độc lập. **Exports** chứa MP4. **Voices** chứa mô hình giọng. SRT vào thư mục tải của trình duyệt. Để chuyển máy, sao lưu cả thư mục dữ liệu và cài lại ứng dụng. Thiếu nguồn thì nhập lại đúng tệp ban đầu rồi mở bản lưu cũ. Không tự động lưu, không sửa tệp nguồn. Chỉ xóa bản sao khi đã kiểm tra các dự án liên quan.

## Tìm video liên quan mỗi 6 giờ

- Theo dõi một từ khóa tại một thời điểm. Gợi ý được rút từ từ thường gặp trong lời thoại hoặc tên dự án, có thể sửa trước khi tìm. Chỉ từ khóa và thông số tìm kiếm gửi tới nguồn được chọn. Không tự tải video, không tự đăng lại nội dung.
- PeerTube dùng Sepia Search, không cần khóa. YouTube dùng YouTube Data API v3, khu vực VN. Muốn dùng YouTube, bật API trong Google Cloud, tạo khóa giới hạn cho API này, đặt biến môi trường người dùng YOUTUBE_API_KEY trong Windows, sau đó khởi động lại ứng dụng. Không đưa khóa vào mã nguồn. Lượt tìm kiếm dùng hạn mức của tài khoản. Kiểm tra giới hạn trước khi dùng.
- Kết quả là tối đa 20 video theo lượng xem trong số video cùng chủ đề mới đăng 7 ngày gần đây. Đây là cách xếp hạng của ứng dụng. Một số chủ đề trên PeerTube có thể trống. Bấm vào kết quả để mở trang gốc.
- Khi mở app, máy kiểm tra mốc đến hạn mỗi 30 giây. Chỉ sau 6 giờ từ lần thành công mới tìm tự động lần tiếp theo. Khi có lỗi sẽ giữ kết quả gần nhất tối đa 7 ngày và thử lại sau 15 phút. Bấm tìm thủ công sẽ cập nhật ngay. **Ngừng theo dõi** xóa từ khóa và kết quả.
- **ENABLE-6H.cmd** đăng ký tác vụ Windows VideoEditApp-6h của người dùng hiện tại. Nó kiểm tra mốc cục bộ mỗi 15 phút và chỉ truy vấn khi đến hạn, nên khi đóng ứng dụng có thể chậm đến 15 phút. Giữ nguyên vị trí thư mục cài. Cần PC bật, đã đăng nhập và có mạng. Sau khi ngủ hoặc tắt máy, app cập nhật bù khi có thể. Chạy **DISABLE-6H.cmd** để gỡ tác vụ nền trước khi di chuyển hoặc xóa ứng dụng. Không có máy chủ đám mây chạy khi PC tắt.

## GitHub

Kho [adumaVn007/VideoEditApp](https://github.com/adumaVn007/VideoEditApp) đã được tạo và công khai. Không cần chạy CREATE-GITHUB.cmd. Khi nâng cấp từ v0.1, giải nén sang thư mục mới và chạy START.cmd. Giữ nguyên thư mục dữ liệu. Nếu đã bật lịch nền, chạy DISABLE-6H.cmd ở thư mục cũ trước khi bật lại ở thư mục mới.

## Kiểm tra kỹ thuật

Chạy `.venv\Scripts\python.exe -m unittest -v` trong thư mục nguồn. Các bài kiểm tra tạo tệp tạm riêng, chạy FFmpeg, kiểm tra khung hình, luồng âm thanh im lặng, nhập và xuất phụ đề, bản lưu, hủy, tệp thiếu và đồng hồ giả lập. Bộ kiểm thử API dùng phản hồi mô phỏng. Bộ thử không tải mô hình và không dùng hạn mức API. Các bài mới kiểm tra render hiệu ứng, nhạc/logo, WAV, ghép video, OCR (bỏ qua nếu thiếu Tesseract/eng), TTS qua giọng mô phỏng và tải URL qua phản hồi giả lập. Chạy thêm `node test_web.js` để kiểm tra phép tính khung hình và liên kết ID giao diện. Các bài Node không thay cho kiểm thử GUI/MediaRecorder trên trình duyệt thật.

## Phần mềm và mô hình tải riêng

- [imageio-ffmpeg](https://pypi.org/project/imageio-ffmpeg/0.6.0/) dùng giấy phép BSD. [FFmpeg](https://ffmpeg.org/legal.html) có điều kiện LGPL hoặc GPL tùy cấu hình, bản có libx264 thường theo GPL.
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper) và [Whisper](https://github.com/openai/whisper) theo MIT. [Ollama](https://github.com/ollama/ollama) theo MIT và [Qwen3 1.7B](https://ollama.com/library/qwen3:1.7b) theo Apache 2.0.
- [Piper](https://github.com/OHF-Voice/piper1-gpl) theo GPLv3. Đọc điều kiện riêng của [VAIS 1000](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/vi/vi_VN/vais1000/medium/MODEL_CARD) và [Lessac](https://huggingface.co/rhasspy/piper-voices/blob/v1.0.0/en/en_US/lessac/medium/MODEL_CARD) trước khi sử dụng, đặc biệt với nội dung thương mại. Ghi công theo yêu cầu của nguồn.
- Gói mã nguồn không kèm các bản nhị phân hoặc trọng số này. Kiểm tra nghĩa vụ giấy phép trước khi phân phối bản tích hợp. Chỉ dùng tư liệu và bản thu có quyền sử dụng.
