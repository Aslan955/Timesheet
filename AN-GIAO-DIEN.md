# Phần đã ẩn / không có trên giao diện — đọc trước khi viết tài liệu

Cập nhật 22/12/2026. Mục đích: AI / người viết tài liệu (SRS, HDSD, mô tả màn hình) **không mô tả nhầm** các màn, khối, trường, logic
đang có trong code nhưng **người dùng không thấy trên giao diện**, hoặc chỉ là công cụ thử của prototype.

## 0. Quy ước đánh dấu trong code

Mỗi chỗ ẩn có 1 dòng chú thích bắt đầu bằng **`@an-giao-dien`** ngay tại chỗ đó, kèm loại:

| Loại | Ý nghĩa | Khi viết tài liệu |
|---|---|---|
| `MÀN` | Màn còn route trong code nhưng không có trên menu / không nút nào mở tới, hoặc có trên menu nhưng chỉ là khung trống | Không mô tả như màn đang dùng |
| `KHỐI` | Khối / nút / kênh trong 1 màn bị tắt (vd điều kiện `false`, cờ `..._ENABLED = false`) | Không mô tả |
| `TRƯỜNG` | Trường dữ liệu có trong kiểu dữ liệu nhưng không hiện trên giao diện (chỉ dùng tính toán, hoặc không nơi nào đọc) | Không đưa vào danh sách trường của màn; nếu là trường tính toán thì chỉ nhắc ở phần logic |
| `LOGIC` | Hàm / prop / tham số còn trong code nhưng không còn được gọi, hoặc logic chạy ngầm không có ô trên giao diện | Không mô tả như chức năng người dùng thao tác |
| `CHỈ-PROTOTYPE` | Phần chỉ có ở prototype để minh hoạ / thử (không có trên hệ thống thật) | Không đưa vào tài liệu nghiệp vụ |

Tìm tất cả: `grep -rn "@an-giao-dien" src` (hoặc tìm chữ `@an-giao-dien` trong VS Code).

**Quy định chung — luôn là CHỈ-PROTOTYPE (không đánh dấu từng chỗ):** các ô "Xem với tư cách", "Vai trò", "Đang xem với", chọn người dùng giả lập,
nút "Đặt lại dữ liệu mẫu", dữ liệu mẫu sinh tự động. Đây là công cụ thử trên prototype — hệ thống thật lấy theo tài khoản đăng nhập và phân quyền.

## 1. Màn còn trong code nhưng không có trên menu

| Màn (tên route) | Tình trạng | Nơi đánh dấu |
|---|---|---|
| Projects | Ẩn khỏi menu Quản trị dự án & Tài chính (không có trong `PM_VISIBLE_SCREENS`) | `src/App.tsx`, `src/constants.ts` |
| Thông tin tài chính dự án | như trên | như trên |
| Kế hoạch thu chi | như trên | như trên |
| Toàn cảnh thu chi | như trên | như trên |
| Work Order, Resource Allocation, Projects Cost Efficiency | Ẩn khỏi menu, cũng chưa có màn (chưa làm) | `src/constants.ts` |
| Timesheet Dự Án | Không có trên menu, không nút nào mở tới | `src/App.tsx` |
| Chấm công | Bỏ khỏi menu Timekeeping 24/12/2026, thay bằng Timesheet V3 › Tổng hợp công (HCNS); route vẫn giữ, trang chủ còn 2 chỗ bấm mở tới | `src/App.tsx`, `src/constants.ts`, `src/components/DashboardPage.tsx` |
| Cảnh báo đánh giá định kỳ, Danh sách đánh giá | Không có trên menu (menu chỉ có "Đánh giá định kỳ") | `src/App.tsx` |
| Ứng viên, Chi tiết ứng viên (Giao diện mới) | Không có trên menu, không nút nào mở tới | `src/App.tsx` |
| Recruitment 2 — các màn " · V2" (Quản lý ứng viên, Yêu cầu tuyển dụng, Mẫu email, danh mục) | Ẩn khỏi menu từ 16/11/2026, route vẫn giữ | `src/App.tsx`, `src/constants.ts` |

Đã **xoá hẳn** (không còn code): Lập kế hoạch khối (14/12/2026); màn Timekeeping › Tổng hợp công (24/12/2026 — gộp vào Timesheet V3, vai trò HCNS, 2 tab Tổng hợp công và Công phát sinh sau khoá).

## 2. Có trên menu nhưng chưa có chức năng

- **Khung trống** (PmPlaceholderPage): Dòng tiền, Nhật ký dự án — `src/constants.ts` (`PM_PLACEHOLDER_SCREENS`).
- **Chưa làm** (chỉ hiện "This section is currently under development"): Salary History, Certificate Management, Bidding, Time Attendance,
  PayAdjustment, Bonus, Holidays, Roles, Users, Customers, Position & Level, Project Types, Department Sign, Organization, Noti Management.

## 3. Khối / nút đang tắt trong màn

| Màn | Khối | Nơi |
|---|---|---|
| Tuyển dụng › hồ sơ ứng viên | "Import dữ liệu cá nhân từ file (Excel/CSV)" — tạm ẩn | `src/components/CandidatePage.tsx` |
| MarCom (Sinh nhật / Email tự động) | Kênh đăng bài Microsoft Teams (bật đăng, giờ đăng, khoá ảnh) — `TEAMS_POST_ENABLED = false` | `src/marcom/marcomData.ts`, `src/components/marcom/MarcomEmailPage.tsx` |
| Overtime | Tab "OT vào lương" và "Quy tắc tính" — CHỈ-PROTOTYPE (minh hoạ logic, không có trên màn thật) | `src/components/OvertimePage.tsx` |
| Khế ước vay | Tab "Lịch đến hạn" (dạng Theo ngày, Theo tháng, Biểu đồ) — ẩn 22/12/2026, thay bằng tab "Biểu đồ"; `SHOW_SCHEDULE_TAB = false` | `src/components/loan/LoanPage.tsx`, `src/components/loan/LoanLists.tsx` (`ScheduleTab`), `src/components/loan/LoanScheduleCharts.tsx` |
| Khế ước vay | Bộ 20 trường hợp mẫu của tab Hạn mức tín dụng (đơn vị MAU01–MAU20, MAU17 và MAU18 lấy theo bảng tính Kế toán) và nút "Thêm / Xoá trường hợp mẫu" — CHỈ-PROTOTYPE, để đối chiếu công thức (22/12/2026) | `src/business/loanCases.ts`, `src/business/loanStore.ts`, `src/components/loan/LoanPage.tsx` |
| Khế ước vay | Nút "Xoá dữ liệu" và "Nạp lại dữ liệu mẫu" (có hỏi lại, luôn giữ Danh mục) — CHỈ-PROTOTYPE. Từ 22/12/2026 màn mở ra không có dữ liệu mẫu cũ, chỉ có Danh mục và bộ trường hợp mẫu | `src/components/loan/LoanPage.tsx`, `src/components/loan/LoanLists.tsx` |
| Khế ước vay | Ô "Xem với tư cách" (CFO, Admin, Kế toán, BOD) — CHỈ-PROTOTYPE, để thử quyền; nút "Import số liệu ban đầu" chỉ hiện với CFO, Admin (25/12/2026) | `src/components/loan/LoanPage.tsx` |
| Khế ước vay | Chú thích công thức cột: dòng ngay dưới tiêu đề cột, khối công thức và thao tác cuối bảng ở mọi tab, nút "Ẩn / Hiện chú thích cột" — đã ẩn hẳn từ 25/12/2026, `SHOW_NOTES_TOGGLE = false`; chỉ còn biểu tượng ⓘ cạnh tiêu đề — CHỈ-PROTOTYPE, chỉ để chốt công thức với người dùng (22/12/2026). Nội dung công thức dùng làm nguồn khi viết SRS phần logic, nhưng không mô tả các chú thích này như chức năng trên màn | `src/components/loan/FormulaNote.tsx`, `src/components/loan/LoanGrid.tsx`, `src/components/loan/LoanPage.tsx` |
| Công nợ phải thu (tab Công nợ phải thu và Công nợ khó đòi) | 2 dòng trên bảng: "Đang xem với tư cách…" và "Email nhắc công nợ" — ẩn 23/12/2026; `SHOW_INFO_ROWS = false`. Email nhắc vẫn gửi theo màn Phân quyền | `src/components/ReceivablePage.tsx` |
| Công nợ phải thu › Phân quyền | Khung "Email thông báo đã gửi trong phiên" (hộp thư giả lập email Đã điều chỉnh lịch TT / Phát sinh khoản thu) — CHỈ-PROTOTYPE; hệ thống thật chỉ gửi email, không có danh sách trên màn (16/12/2026, CR-20261216-002) | `src/components/ReceivablePermissionPage.tsx`, `src/business/ReceivableContext.tsx` (`outbox`) |
| Tuyển dụng › Dashboard team TA | Khối "Phân quyền — Dashboard team TA" (ma trận quyền View / Export / EditRp) — CHỈ-PROTOTYPE; hệ thống thật cấp quyền ở Quản trị › Vai trò (16/12/2026) | `src/components/recruitment/RcTaDashboardPage.tsx` |
| Công nợ phải trả › Dashboard | Nút "+ Dữ liệu test (150 khoản)" / "Bỏ dữ liệu test" ở thanh đầu tab — CHỈ-PROTOTYPE: sinh 150 khoản chi giả (mã `AP-test-*`, nội dung "(dữ liệu test)") để xem Dashboard và lưới khi dữ liệu lớn (21/12/2026) | `src/components/PayablePage.tsx`, `src/business/payableStore.ts` (`addTestPayables`) |
| Quản lý hợp đồng › Chi tiết | Mốc mẫu (khi PAKD chưa nhập mốc) — CHỈ-PROTOTYPE, không tính vào chỉ số nào (22/12/2026) | `src/business/contractStore.ts`, `src/components/BizContractPage.tsx` |
| Timesheet V3 › Công phát sinh sau khoá | Nút "Giả lập duyệt sau khoá" — CHỈ-PROTOTYPE (24/12/2026) | `src/components/AttendanceLateReport.tsx` |
| Bảng màu & Design system › Phân quyền | Tab ma trận quyền — CHỈ-PROTOTYPE; hệ thống thật cấp quyền ở Quản trị › Vai trò (22/12/2026) | `src/components/design/DesignStudioPage.tsx` |

## 4. Logic còn trong code nhưng không có trên giao diện / không còn dùng

- `BusinessProjectContext.savePlanMonths` — không còn được gọi (màn Lập kế hoạch khối đã bỏ). Số kế hoạch có sẵn trong `project.plan` vẫn được Báo cáo / Tổng quan đọc.
- `BizReportPage` prop `onNavigate` — không còn dùng.
- `CandidatePage` `pageSize` / `currentPage` / `paged` — không dùng để hiển thị (bảng ứng viên phân trang bằng DataTable).
- `ResourcesTab` — kỳ phân bổ không có ô nhập, luôn lấy thời gian dự án.
- Dashboard team TA `TaFilter.statuses` — trạng thái yêu cầu cố định "Đang tuyển", không có ô lọc (D-1, D-2); chỉ hiện ở dòng meta. `src/recruitment/rc/taDash.ts`
- Mục tiêu kinh doanh `GdkTab` — các nhánh cho CFO / BOD (`!canEdit`, `companyEdit`: khối "Tất cả" ở chế độ lập, ô Kỳ kế hoạch chỉ xem) không còn tới được: từ 21/12/2026 CFO / BOD dùng tab *Tổng hợp mục tiêu* (`ReviewerTab`, CR-20261221-001). `src/components/BizTargetPage.tsx`

## 5. Trường dữ liệu không hiện trên giao diện

Quét tự động 14/12/2026 (trường khai báo trong kiểu dữ liệu nhưng không file giao diện `.tsx` nào đọc tới). Mỗi trường có dòng `@an-giao-dien TRƯỜNG` ngay trên khai báo.

- `src/business/BusinessProjectContext.tsx`
  - chỉ dùng trong logic (projectClose.ts): BizCloseRequest.snapshot, CloseSnapshot.pakdVersion
- `src/business/finCostStore.ts`
  - chỉ dùng trong logic (finCostStore.ts): FinSources.mgmtOf
- `src/business/overview.ts`
  - chỉ dùng trong logic (overview.ts): Receivable.oldestDue
- `src/business/projectClose.ts`
  - chỉ dùng trong logic (projectClose.ts): CloseLine.lowerBetter
- `src/components/PeriodicEvaluationPage.tsx`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): RoleConfig.accentColor, RoleConfig.primaryActions, EvaluationRecord.customTemplateName
- `src/components/PersonalTimesheetCalendar.tsx`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): DayCellData.monthNum
- `src/components/contracts/catalog.ts`
  - chỉ dùng trong logic (catalog.ts): TemplateDef.fileUrl
- `src/components/plmTypes.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): Project.sale_id, StageCosts.stage_id
- `src/components/process/processStore.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): FieldCfg.orgLevel
- `src/components/ticket/ticketStore.ts`
  - chỉ dùng trong logic (ticketStore.ts): Ticket.waitingSince
- `src/constants.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): NavItem.path, TimesheetEntry.hasEvidenceDoc, TimesheetEntry.lastSyncTime, LeaveBalance.carriedForward, SystemConfig.accrualDay, SystemConfig.accrualValue, SystemConfig.accrualProbation, SystemConfig.maxNegativeBalance, SystemConfig.carryoverDate, SystemConfig.maxCarryoverDays, SystemConfig.minLeaveUnit
- `src/crm/crmData.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): Gift.occurrenceKey, Occurrence.externalId, Occurrence.libraryId
- `src/crm/crmStore.ts`
  - chỉ dùng trong logic (crmStore.ts, salaryData.ts): CrmState.meId
- `src/finance/laborCost.ts`
  - chỉ dùng trong logic (laborCost.ts): UserMeta.pendingWeeks, EmployeeResult.pendingWeeks, LaborResult.unallocated
- `src/marcom/marcomData.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): MarcomEmployee.photoUpdatedAt
- `src/onboarding/onboardingData.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): OnbRecord.returnReason, OnbRecord.cancelledBy, OnbRecord.cancelledAt
- `src/onsite/onsiteData.ts`
  - chỉ dùng trong logic (onsiteData.ts): ClosingDay.frozenAt
  - không nơi nào đọc (chỉ khai báo / được ghi vào): Clawback.sourceId
  - chỉ dùng trong logic (salaryData.ts): OnsiteClosing.unclosedRecs
- `src/payroll/salary/salaryData.ts`
  - chỉ dùng trong logic (salaryData.ts): UserProfile.UserId, Contract.ContractType, Contract.InsuranceStartDate, SalaryHistory.EffectiveDate, SalaryHistory.GrossIncome, SalaryHistory.InsuranceSalary, SalaryHistory.TransportationAllowance, SalaryHistory.MobileAllowance, SalaryHistory.AccommodationAllowance, SalaryHistory.EstimatedPerformanceBonus, MonthTimesheet.TotalPayableWork, MonthTimesheet.TotalPayableWork1, MonthTimesheet.TotalPayableWork2, PackageOverTime.HRApproveDate, PackageOverTime.HRStatusId, PackageOverTime.PackageAmount, EmployeeBonus.PMOStatusId, EmployeeBonus.PackageAmount, BackPay.PackageAmount, Holiday.BonusPaymentDate, Holiday.HasHolidayBonus, Holiday.BonusIntern, Holiday.BonusProbation, Holiday.BonusOfficial, Dependent.UserProfileId, Dependent.IsCalculated, StaffWorklog.WorkDate, StaffWorklog.IsStaff, Salary.UserId, Salary.SalaryBased1, Salary.SalaryBased2, Salary.OnsiteShiftsWithCoef1, Salary.OnsiteUnitsLT30, Salary.OnsiteUnitsGE30, Salary.AnnualLeavePay, Salary.TaxingLunch, SalaryDb.histories, SalaryDb.timesheets, SalaryDb.hourlyOTs, SalaryDb.packageOTs, SalaryDb.bonuses, SalaryDb.backpays, SalaryDb.holidays, Profile.isAdmin, Profile.meName, ImportResult.Success, ImportResult.UpdatedCount
  - không nơi nào đọc (chỉ khai báo / được ghi vào): LeaveRequest.TotalHours
  - chỉ dùng trong logic (crmStore.ts, salaryData.ts): Profile.meId
- `src/pmo/pmoData.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): Wp.dodPass
- `src/projects/projectData.ts`
  - chỉ dùng trong logic (bizLink.ts, projectData.ts): QProject.bizStatus
  - chỉ dùng trong logic (projectData.ts): QProject.legacyPoints
- `src/recruitment/rc/taDash.ts`
  - không nơi nào đọc (chỉ khai báo / được ghi vào): TaJob.endDate (16/12/2026)

## 6. Khi sửa code

- Ẩn / bỏ / tắt màn, khối, trường, logic nào ⇒ thêm dòng `@an-giao-dien <LOẠI>: <mô tả> — <lý do / ngày>` tại chỗ đó **và** cập nhật file này.
- Hiện lại ⇒ xoá dòng đánh dấu và xoá khỏi file này.
- Xoá hẳn code ⇒ xoá dòng đánh dấu, ghi vào mục "Đã xoá hẳn".
