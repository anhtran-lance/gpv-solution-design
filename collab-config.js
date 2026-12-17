/* Cấu hình lớp cộng tác (sửa trực tiếp, lịch sử, bình luận).
   - Để firebase = null: chạy "chế độ thử", dữ liệu chỉ lưu trên trình duyệt này.
   - Dán cấu hình Firebase (Project settings → Your apps → Web app) vào firebase để dùng chung giữa nhiều người.
   - requireCode = true: người dùng phải nhập "mã truy cập" trước khi sửa/bình luận; mã này là đường dẫn dữ liệu bí mật (xem HUONG-DAN-COLLAB.md). */
window.CX_CONFIG = {
  site: 'gia-phong-viet-solution-design-v1',
  requireCode: true,
  firebase: {
    apiKey: 'AIzaSyDhDU-71spCjlmMywJqCe4YzC-BHGI7HHg',
    authDomain: 'gpv-solution.firebaseapp.com',
    projectId: 'gpv-solution',
    storageBucket: 'gpv-solution.firebasestorage.app',
    messagingSenderId: '887164785294',
    appId: '1:887164785294:web:d887a72edd7ff70b5aafdf'
  }
  /* Ví dụ:
  firebase: {
    apiKey: '...', authDomain: '...firebaseapp.com', projectId: '...',
    storageBucket: '...', messagingSenderId: '...', appId: '...'
  }
  */
};
