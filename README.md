# Game đua xe 3D đơn giản

Game đua xe chạy ngay trên trình duyệt, viết bằng JavaScript và [Three.js](https://threejs.org). Bạn đua ba vòng với ba đối thủ do máy lái và xuất phát ở cuối hàng.

**[Chơi ngay trên trình duyệt](https://hoang1015.github.io/game-dua-xe-3d-don-gian/)**

![Xe đỏ của người chơi đang bám theo xe xanh vào khúc cua](docs/screenshot.png)

## Cách chơi

Mở [link chơi](https://hoang1015.github.io/game-dua-xe-3d-don-gian/) là vào game luôn, không cần tải về.

Muốn chơi khi không có mạng, hãy tải mã nguồn về (**Code → Download ZIP**), giải nén ra một thư mục rồi bấm đúp vào `index.html`. Không cần cài đặt gì, vì Three.js đã có sẵn trong thư mục `vendor`.

| Phím | Tác dụng |
| --- | --- |
| `↑` `↓` hoặc `W` `S` | Ga, phanh và lùi |
| `←` `→` hoặc `A` `D` | Đánh lái |
| `Cách` | Phanh tay để trượt vào cua |
| `C` | Đổi góc nhìn |
| `R` | Đưa xe về giữa đường |
| `P` hoặc `Esc` | Tạm dừng |
| `M` | Bật, tắt tiếng |

Nếu đang bật bộ gõ tiếng Việt, hãy dùng các phím mũi tên vì bộ gõ có thể chặn phím `W`. Trên điện thoại, game tự hiện nút cảm ứng.

Mẹo: chạy lên cỏ sẽ bị chậm lại, nên nhả ga và phanh trước khi vào cua. Kỷ lục vòng được lưu trong trình duyệt.

## Cấu trúc mã nguồn

| Tệp | Nội dung |
| --- | --- |
| `js/track.js` | Hình dạng đường đua, cây cối, khán đài |
| `js/car.js` | Vật lý xe, va chạm, đối thủ máy, mô hình xe |
| `js/game.js` | Vòng lặp chính, luật đua, camera, menu |
| `js/hud.js` | Đồng hồ, bản đồ nhỏ, bảng kết quả |
| `js/input.js` | Bàn phím và nút cảm ứng |
| `js/audio.js` | Tiếng máy, tiếng lốp |
| `js/utils.js` | Hàm nhỏ dùng chung: giới hạn số, làm mượt, đổi giờ |

Vài chỗ dễ chỉnh:

- Số vòng, tên và độ giỏi của đối thủ: `LAPS`, `RACERS`, `DIFFICULTY` ở đầu `js/game.js`.
- Tốc độ, phanh, độ bám đường: các hằng số ở đầu `js/car.js`.
- Hình dạng đường đua: `CONTROL_POINTS` ở đầu `js/track.js`.

## Giấy phép thư viện

Three.js dùng giấy phép MIT, xem `vendor/THREE-LICENSE.txt`.
