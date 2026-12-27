import { useId, type ReactNode } from 'react';
import { Logo } from '../ui/components/Logo';
import { ThemeToggle } from '../ui/components/ThemeToggle';
import { card, chip } from '../ui/styles/classes';

const REPO = 'https://github.com/ninhhaidang/shopeestatx';

const PERMISSIONS = [
  ['storage', 'Lưu lịch sử, ngân sách và thông tin cần thiết để mở dashboard và phối hợp các lượt quét.'],
  ['scripting', 'Chạy mã đóng gói sẵn trên tab Shopee để đọc danh sách đơn và báo tiến độ.'],
  ['sidePanel', 'Mở dashboard trong bảng bên của Chrome cạnh tab nguồn.'],
  ['https://shopee.vn/*', 'Nhận biết tab đang mở shopee.vn và đọc đơn ở đó bằng phiên đăng nhập hiện tại.'],
] as const;

const linkClass = 'text-accent-text underline underline-offset-4 hover:text-accent-hover';

/** A numbered policy section; the heading still reads "1. Tổng quan (Overview)" as one string. */
function Section({ n, title, en, children }: { n: number; title: string; en: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${card} grid gap-x-4 sm:grid-cols-[2rem_minmax(0,1fr)]`}>
      <span aria-hidden="true" className="num text-lg font-semibold leading-7 text-accent-text">
        {n}
      </span>
      <div className="min-w-0">
        <h2 id={id} className="mb-3 text-lg font-semibold">
          <span className="sr-only">{n}. </span>
          {title} <span className="text-sm font-normal text-muted">({en})</span>
        </h2>
        <div className="flex flex-col gap-2 text-sm leading-relaxed text-muted [&_strong]:text-fg">{children}</div>
      </div>
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="ml-5 list-disc">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

const code = (text: string) => <code className="rounded bg-bg px-1 font-mono text-[0.9em] text-fg">{text}</code>;

/** Privacy policy. Wording is legal text: keep it identical to the published policy. */
export function Privacy() {
  return (
    <div className="min-h-screen bg-bg text-fg">
      <div className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <ThemeToggle />
        </div>
      </div>

      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-2 flex flex-col gap-2">
          <h1 className="text-3xl font-semibold">Chính sách bảo mật</h1>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className={chip}>Cập nhật lần cuối: 27/12/2026</span>
            <em>Privacy Policy</em>
          </p>
        </header>

        <main className="flex flex-col gap-4">
          <Section n={1} title="Tổng quan" en="Overview">
            <p>
              ShopeeStatX giúp bạn xem và phân tích chi tiêu của chính mình trên Shopee Việt Nam. Tiện ích tính toán trong trình
              duyệt. Nhà phát triển không nhận bản sao lịch sử đơn hàng hoặc hồ sơ Shopee của bạn.
            </p>
            <p lang="en">
              <em>ShopeeStatX analyses your orders locally. It uses your existing Shopee session to retrieve orders and may load
              your avatar from Shopee. The developer does not receive your order history or profile. You control exports and
              whether a shared image includes your name or avatar.</em>
            </p>
          </Section>

          <Section n={2} title="Dữ liệu và mục đích sử dụng" en="Data and purpose">
            <p>
              Khi bạn mở tiện ích, ShopeeStatX kiểm tra địa chỉ tab hiện tại để xác định bạn có đang ở shopee.vn hay không. Tiện
              ích có thể hiển thị lại tên, ảnh đại diện và thống kê từ lịch sử đã lưu mà không quét đơn mới.
            </p>
            <p>
              Khi bạn chọn «Bắt đầu phân tích», «Làm mới», «Phân tích lại» hoặc thử lại, tiện ích dùng phiên đăng nhập sẵn có trên
              tab Shopee để yêu cầu danh sách đơn hàng. Tiện ích không yêu cầu bạn nhập mật khẩu và không lưu mật khẩu hay cookie
              đăng nhập.
            </p>
            <List
              items={[
                'Mã đơn hàng, mã và tên shop, tên tài khoản bán hàng, sản phẩm, số lượng, giá, tổng tiền, trạng thái và thời điểm giao hàng được dùng để tính chi tiêu, lọc đơn, so sánh với ngân sách và ước tính hạng thành viên.',
                'Tiện ích dùng mã tài khoản và tên đăng nhập để tránh gộp nhầm lịch sử. Tên đăng nhập hoặc tên hiển thị dùng cho lời chào và ảnh tổng kết nếu bạn chọn hiện tên. Khi có ảnh đại diện, trình duyệt có thể tải ảnh từ máy chủ ảnh của Shopee để hiển thị trong tiện ích hoặc trên ảnh bạn tạo.',
                'Mã tab nguồn và mã yêu cầu dùng một lần giúp mở đúng màn hình và làm mới từ đúng tab. Tiện ích không theo dõi lịch sử duyệt web của bạn.',
              ]}
            />
          </Section>

          <Section n={3} title="Quyền truy cập và lý do" en="Permissions">
            <dl className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {/* Column labels; the dt/dd pairs already carry the meaning for screen readers. */}
              <div aria-hidden="true" className="hidden gap-4 px-3 py-2 text-xs font-medium sm:flex">
                <span className="w-44 shrink-0">Quyền</span>
                <span>Lý do sử dụng</span>
              </div>
              {PERMISSIONS.map(([name, reason]) => (
                <div key={name} className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
                  <dt className="shrink-0 font-mono font-semibold break-all text-accent-text sm:w-44 sm:whitespace-nowrap">{name}</dt>
                  <dd>{reason}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section n={4} title="Xuất và chia sẻ dữ liệu" en="Exports and sharing">
            <p>
              Tệp Excel, CSV và bản in hoặc PDF chứa chi tiết các đơn theo bộ lọc của bạn. Các tệp này có thể bao gồm mã đơn, tên
              shop và sản phẩm. Hãy kiểm tra nội dung trước khi gửi cho người khác.
            </p>
            <p>
              Ảnh PNG hiển thị số liệu tổng hợp. Trong mục «Tài khoản trên ảnh», mặc định là «Ẩn». Chọn «Tên» để thêm tên đăng nhập
              hoặc tên hiển thị, hoặc «Ảnh và tên» để thêm cả ảnh đại diện nếu có. Từ bản 3.6.3, tiện ích chỉ nhớ mẫu và tỉ lệ ảnh. Mỗi lần mở hộp tạo ảnh,
              tài khoản được ẩn. Thẻ tổng kết năm luôn ẩn tài khoản khi lưu nhanh. Bản 3.6.2 có thể dùng lại lựa chọn hiện tài khoản từ lần trước.
            </p>
            <p className="rounded-lg bg-bg p-3">
              <strong>Xem kỹ ảnh trước khi lưu hoặc sao chép.</strong> Chọn «Ẩn» không thay đổi ảnh đã lưu hoặc đã sao chép. Muốn
              thay ảnh trong bộ nhớ tạm, hãy sao chép lại.
            </p>
            <p>
              Tiện ích không tự đăng ảnh hoặc gửi tệp. Khi bạn dán, gửi, in hoặc mở liên kết ngoài, ứng dụng, dịch vụ hoặc người
              nhận mà bạn chọn có thể nhận dữ liệu theo thao tác của bạn. ShopeeStatX không bán dữ liệu, không dùng dữ liệu để
              quảng cáo hay chấm điểm tín dụng và không tích hợp công cụ theo dõi hành vi.
            </p>
            <p>
              ShopeeStatX sử dụng dữ liệu người dùng theo Chính sách dữ liệu người dùng của Chrome Web Store, bao gồm các yêu cầu
              về Giới hạn sử dụng (Limited Use).
            </p>
            <p lang="en">
              <em>The use of information received by ShopeeStatX adheres to the Chrome Web Store User Data Policy, including the
              Limited Use requirements.</em>
            </p>
          </Section>

          <Section n={5} title="Lưu trữ, thay thế và xoá" en="Storage and deletion">
            <p>
              Mỗi hồ sơ Chrome lưu lịch sử của một tài khoản Shopee trong {code('chrome.storage.local')}. Tiện ích lưu ngân sách,
              giao diện và tuỳ chọn ảnh trên máy. Yêu cầu mở dashboard dùng {code('chrome.storage.session')} hoặc bộ nhớ cục bộ khi
              cần. ShopeeStatX không đồng bộ lịch sử lên đám mây.
            </p>
            <List
              items={[
                'Khi quét lại cùng tài khoản, tiện ích cập nhật đơn trùng mã và giữ các đơn cũ mà Shopee không trả về. Bản lưu có dấu hiệu trùng do mã cũ có thể đã bị làm tròn được giữ riêng để đối chiếu và tạm bỏ khỏi thống kê.',
                'Khi nhận diện tài khoản khác, tiện ích chỉ thay thế lịch sử khi bạn xác nhận. Nếu thiếu thông tin để so sánh, bạn có thể chọn «Cùng tài khoản – hợp nhất», «Thay thế lịch sử» hoặc «Huỷ». Chỉ hợp nhất khi bạn chắc chắn hai lịch sử thuộc cùng một tài khoản.',
                'Huỷ hoặc đóng hộp thoại sẽ giữ nguyên lịch sử. Nếu phát hiện tài khoản thay đổi giữa lúc quét, tiện ích bỏ kết quả của lượt đó. Khi bạn chuyển tài khoản, các dashboard cũ sẽ ẩn dữ liệu trước đó.',
                'Gỡ tiện ích để xoá dữ liệu do tiện ích lưu trong hồ sơ Chrome. Bạn cần tự xoá các tệp, ảnh, bản in và bản sao đã chia sẻ ở nơi khác.',
              ]}
            />
          </Section>

          <Section n={6} title="Tính độc lập" en="Independence">
            <p>
              ShopeeStatX là dự án mã nguồn mở độc lập, không liên kết chính thức với Shopee. Bạn cần đăng nhập Shopee để lấy đơn
              mới. Bạn không cần tạo tài khoản ShopeeStatX.
            </p>
          </Section>

          <Section n={7} title="Liên hệ" en="Contact">
            <p>Bạn có thể hỏi về quyền riêng tư qua GitHub. Vui lòng che tên tài khoản, mã đơn và thông tin cá nhân trước khi đăng câu hỏi công khai.</p>
            <List
              items={[
                <>
                  GitHub Issues:{' '}
                  <a className={linkClass} href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer">
                    github.com/ninhhaidang/shopeestatx/issues
                  </a>
                </>,
                <>
                  GitHub:{' '}
                  <a className={linkClass} href="https://github.com/ninhhaidang" target="_blank" rel="noopener noreferrer">
                    github.com/ninhhaidang
                  </a>
                </>,
              ]}
            />
          </Section>
        </main>

        <footer className="mt-4 text-center text-sm text-muted">
          ShopeeStatX &nbsp;•&nbsp; MIT License &nbsp;•&nbsp;{' '}
          <a className={linkClass} href={REPO} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </footer>
      </div>
    </div>
  );
}
