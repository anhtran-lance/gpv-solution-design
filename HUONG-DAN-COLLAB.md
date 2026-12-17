# Lớp sửa trực tiếp, lịch sử và bình luận: hướng dẫn bật cho khách

Trang này đã có sẵn thanh công cụ ở dưới màn hình: **Xem · Sửa · Bình luận · Ý kiến · Thay đổi**.
## Trạng thái hiện tại (đã bật ngày 18/12/2026)
- **Đã bật dùng chung.** Firebase project `gpv-solution` (tài khoản Google base.vn của người phụ trách), Firestore vùng asia-southeast1, rules trong `firestore.rules` đã Publish, Web app `gpv-solution-web`, `requireCode: true`.
- **Link web:** https://anhtran-lance.github.io/gpv-solution-design/ (GitHub Pages, repo Public `anhtran-lance/gpv-solution-design`, nhánh `main`). Cập nhật nội dung: chép đè file vào repo rồi push.
- Dữ liệu nằm dưới `site` = `gia-phong-viet-solution-design-v1` + mã truy cập (băm). Mã truy cập **không ghi trong file nào**; người phụ trách giữ và gửi khách. Quy tắc rules hiện cho phép xoá `edits` và `comments`, không cho xoá `history`; muốn dọn sạch hoàn toàn thì đổi `site`.
- Đã nghiệm thu trên link thật: sửa chữ đỏ, lịch sử cũ/mới, bình luận, dữ liệu nằm ở Firestore (đọc lại được bằng REST và sau khi xoá dữ liệu cục bộ của trình duyệt). Dữ liệu thử đã dọn bằng cách xoá doc thử và đổi `site`.
- Lưu ý: repo Public nên ai có link đều **xem** được nội dung; mã truy cập chỉ chặn sửa và bình luận.

Phần "Bật dùng chung" bên dưới là cách làm đã thực hiện, giữ lại để tham khảo khi dựng cho khách khác.

## Khách dùng như thế nào
- **Sửa:** bấm "Sửa" → bấm vào đoạn chữ → gõ → Enter để lưu (Esc để huỷ). Đoạn đã sửa hiện **chữ đỏ + vạch đỏ bên trái**.
- **Bình luận:** bấm "Bình luận" rồi bấm vào đoạn cần góp ý, hoặc bôi đen cụm chữ rồi bấm nút "Bình luận" nổi lên. Dấu vàng hiện ở lề phải cạnh đoạn đó. Có "Ghi chú chung" cho ý ngoài nội dung đang có.
- **Thay đổi:** danh sách ai sửa gì, lúc nào, **chữ cũ gạch đỏ, chữ mới nền xanh**. Bấm tên phần để nhảy tới đoạn.
- Lần đầu khách nhập tên (và mã truy cập nếu bật).

## Bạn (quản trị) dùng như thế nào
- Mở trang với đuôi `?admin=1` một lần (ví dụ `.../index.html?admin=1`); trình duyệt nhớ. Đuôi `?admin=0` để tắt.
- Tab "Thay đổi": **Chấp nhận** (vạch đỏ chuyển xanh) hoặc **Từ chối** (đoạn trở về bản gốc).
- Nút **Xuất bản chốt**: tải về `index.html` đã gộp các chỗ sửa (chọn gộp cả chưa duyệt hay chỉ đã duyệt), bỏ lớp cộng tác. Chép đè `index.html` trong thư mục rồi đưa lên lại. Chỉ chạy khi mở qua link web.
- `?admin=1` chỉ là công tắc giao diện, **không phải bảo mật**. Ai biết cũng bật được. Dữ liệu vẫn chỉ ghi dưới mã truy cập.

## Bật dùng chung (miễn phí, khoảng 15 phút)
Cần tài khoản Google của bạn (bạn tự đăng nhập, không gửi mật khẩu cho ai).

1. Vào https://console.firebase.google.com → **Add project** (tắt Google Analytics) → đặt tên, ví dụ `gpv-solution`.
2. **Build → Firestore Database → Create database** → chọn vùng gần Việt Nam (asia-southeast1) → **Production mode**.
3. Tab **Rules**: dán nội dung file `firestore.rules` → **Publish**.
4. **Project settings (bánh răng) → Your apps → Web (`</>`)** → đặt tên → copy khối `firebaseConfig`.
5. Mở `collab-config.js`, dán vào `firebase: { ... }` và đặt `requireCode: true`.
6. Chọn mã truy cập (dài, khó đoán, ví dụ 12 ký tự) gửi cho khách. Mã này không nằm trong code; khách nhập lần đầu khi sửa hoặc bình luận.
7. Đưa thư mục lên hosting miễn phí (GitHub Pages hoặc Cloudflare Pages), gửi link cho khách.

Gói Spark miễn phí đủ cho tài liệu này (giới hạn khoảng 50.000 lượt đọc và 20.000 lượt ghi mỗi ngày).

## Giới hạn cần biết
- Ai có link **và** mã truy cập đều sửa và bình luận được. Mã lộ thì đổi `site` trong `collab-config.js` hoặc đổi mã (dữ liệu mới sẽ nằm ở chỗ khác).
- Hai người sửa **cùng một đoạn** cùng lúc: bản lưu sau cùng thắng, lịch sử vẫn ghi cả hai.
- Chỉ sửa được các đoạn chữ tĩnh (khoảng 770 đoạn). Phần minh hoạ chuyển động (hub, bảng kanban, thanh biểu đồ) và ảnh chụp màn hình không sửa được.
- Nếu bạn sửa chữ gốc trong `index.html` sau khi khách đã sửa, các chỉnh sửa cũ của đoạn đó sẽ không còn khớp và không hiện nữa (vẫn nằm trong tab "Thay đổi").
- Chỉ nhận định dạng cơ bản (đậm, nghiêng, xuống dòng); dán vào luôn là chữ thường để tránh mã độc.
