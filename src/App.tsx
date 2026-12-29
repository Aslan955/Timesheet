/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { LeavesPage } from './components/LeavesPage';
import { TimesheetPage } from './components/TimesheetPage';
import { TimesheetApprovalPage } from './components/TimesheetApprovalPage';
import { TimesheetV2Page } from './components/TimesheetV2Page';
import { TimesheetV3Page } from './components/timesheetV3/TimesheetV3Page';
import { ProjectTimesheetPage } from './components/ProjectTimesheetPage';
import { LeaveBalancesPage } from './components/LeaveBalancesPage';
import { SystemConfigurationPage } from './components/SystemConfigurationPage';
import { DashboardPage } from './components/DashboardPage';
import { RequestManagementPage } from './components/RequestManagementPage';
import { AttendancePage } from './components/AttendancePage';
import { DependentPage } from './components/DependentPage';
import { EmployeePage } from './components/EmployeePage';
import { ContractsPage } from './components/ContractsPage';
import { ContractCatalogPage } from './components/contracts/ContractCatalogPage';
import { ContractTemplatePage } from './components/contracts/ContractTemplatePage';
import { ProjectsPage } from './components/ProjectsPage';
import { ProjectFinancePage } from './components/ProjectFinancePage';
import { RevenuePlanPage } from './components/RevenuePlanPage';
import { CompanyOverviewPage } from './components/CompanyOverviewPage';
import { PayrollApprovalPage } from './components/PayrollApprovalPage';
import { PayrollListPage } from './components/PayrollListPage';
import { ReceivablePage } from './components/ReceivablePage';
import { ReceivableProvider } from './business/ReceivableContext';
import { WorkShell } from './components/work/workUi';
import { WorkProjectsPage } from './components/work/WorkProject';
import { MyWorkPage, WorkComparePage, WorkSearchPage } from './components/work/WorkPages';
import { WorkTimesheetPage } from './components/work/WorkTimesheet';
import { WorkBoardPage } from './components/work/WorkBoardConfig';
import { PayablePage } from './components/PayablePage';
import { BizContractPage } from './components/BizContractPage';
import { LoanPage } from './components/loan/LoanPage';
import { OvertimeStaffingPage } from './components/OvertimeStaffingPage';
import { OvertimeProvider } from './overtime/OvertimeContext';
import { PayrollProvider } from './payroll/PayrollContext';
import { OnsiteProvider } from './onsite/OnsiteContext';
import { MyRequestsPage } from './components/MyRequestsPage';
import { WorkHistoryPage } from './components/WorkHistoryPage';
import { ProjectLaborCostPage } from './components/ProjectLaborCostPage';
import { FinancePlanProvider } from './finance/FinancePlanContext';
import { BusinessProjectPage } from './components/BusinessProjectPage';
import { PmoProvider } from './pmo/PmoContext';
import { PmoCockpitPage } from './components/pmo/PmoCockpitPage';
import { PmoPortfolioPage } from './components/pmo/PmoPortfolioPage';
import { PmoInboxPage } from './components/pmo/PmoInboxPage';
import { PmoProjectPage } from './components/pmo/PmoProjectPage';
import { PmoPnlPage } from './components/pmo/PmoPnlPage';
import { PmoReportPage } from './components/pmo/PmoReportPage';
import { PmoAlertPage } from './components/pmo/PmoAlertPage';
import { PmoAllocationPage } from './components/pmo/PmoAllocationPage';
import { PmoResourceRequestPage } from './components/pmo/PmoResourceRequestPage';
import { PmoCapacityPage } from './components/pmo/PmoCapacityPage';
import { PmoTimesheetPage } from './components/pmo/PmoTimesheetPage';
import { PmoUserRolePage } from './components/pmo/PmoUserRolePage';
import { PmoIntegrationPage } from './components/pmo/PmoIntegrationPage';
import { PmoRateCardPage } from './components/pmo/PmoRateCardPage';
import { PmoKhoiConfigPage } from './components/pmo/PmoKhoiConfigPage';
import { PmoAuditPage } from './components/pmo/PmoAuditPage';
import { PmPlaceholderPage } from './components/PmPlaceholderPage';
import { BizTargetPage, BizTargetProvider } from './components/BizTargetPage';
import { PM_PLACEHOLDER_SCREENS } from './constants';
import { BizReportPage } from './components/BizReportPage';
import { FinCostPage } from './components/FinCostPage';
import { PnlPage } from './components/PnlPage';
import { CrmDashboardPage } from './components/crm/CrmDashboardPage';
import { CrmCustomersPage } from './components/crm/CrmCustomersPage';
import { CrmCalendarPage } from './components/crm/CrmCalendarPage';
import { CrmRemindersPage } from './components/crm/CrmRemindersPage';
import { CrmGiftsPage } from './components/crm/CrmGiftsPage';
import { CrmAdminPage } from './components/crm/CrmAdminPage';
import { crm as crmStore } from './crm/crmStore';
import { OverviewPage } from './components/OverviewPage';
import { BusinessProjectProvider } from './business/BusinessProjectContext';
import { OnsiteReportPage } from './components/OnsiteReportPage';
import { OnsitePage } from './components/OnsitePage';
import { LeaveReportPage } from './components/LeaveReportPage';
import { CandidatePage } from './components/CandidatePage';
import { CandidateDetailV2Page } from './components/CandidateDetailV2Page';
import { CatalogPage } from './components/CatalogPage';
import { CompanyPage } from './components/CompanyPage';
import { CatalogProvider, CATALOG_DEFS } from './catalog/CatalogContext';
import { RecruitmentRequestPage } from './components/RecruitmentRequestPage';
import { RecruitmentProvider } from './recruitment/RecruitmentContext';
import { CandidateProvider } from './candidates/CandidateContext';
import { EmailProvider } from './email/EmailContext';
import { EmailTemplatePage } from './components/EmailTemplatePage';
import { OnboardingProvider } from './onboarding/OnboardingContext';
import { RcProvider } from './recruitment/rc/RcContext';
import { CATALOG_MENU } from './recruitment/rc/rcData';
import { RcRequestPage } from './components/recruitment/RcRequestPage';
import { RcCandidatePage } from './components/recruitment/RcCandidatePage';
import { RcCatalogPage } from './components/recruitment/RcCatalogPage';
import { RcMailTemplatePage } from './components/recruitment/RcMailTemplatePage';
import { RcReportPage } from './components/recruitment/RcReportPage';
import { RcTaDashboardPage } from './components/recruitment/RcTaDashboardPage';
import { OnboardingHandoffPage } from './components/onboarding/OnboardingHandoffPage';
import { OnbMailSettingsPage } from './components/onboarding/OnbMailSettingsPage';
import { PeriodicEvaluationPage } from './components/PeriodicEvaluationPage';
import { MarcomProvider } from './marcom/MarcomContext';
import { LanguageProvider } from './i18n/LanguageContext';
import { BirthdayListPage } from './components/marcom/BirthdayListPage';
import { WelcomeOnboardPage } from './components/marcom/WelcomeOnboardPage';
import { MarcomEmailPage } from './components/marcom/MarcomEmailPage';
import { ProcessPage } from './components/process/ProcessPage';
import { MyProcessPage } from './components/process/MyProcessPage';
import { LoginPage, clearLogin, savedLogin, type LoginUser } from './components/LoginPage';
import { AssignedTicketPage, MyTicketPage, QueueTicketPage, TicketConfigPage, TicketMailboxPage, TicketReportPage } from './components/ticket/TicketPages';
import { ProjectsModulePage } from './components/projects/ProjectsModulePage';
import { DesignStudioPage } from './components/design/DesignStudioPage';

export default function App() {
  const [activeItem, setActiveItem] = useState('Mục tiêu kinh doanh'); // màn mở mặc định khi vào hệ thống
  /** CRM: mở hồ sơ khách từ màn khác → chuyển sang Danh bạ khách hàng */
  const openCrmCustomer = (id: string) => {
    crmStore.openCustomer(id);
    setActiveItem('Danh bạ khách hàng');
  };
  const [login, setLogin] = useState<LoginUser | null>(() => savedLogin()); // màn đăng nhập iMIS
  // Chuyển màn từ bên trong một màn khác (vd hồ sơ nhân viên → Hợp đồng lao động)
  useEffect(() => {
    const go = (ev: Event) => setActiveItem((ev as CustomEvent<{ item: string }>).detail.item);
    window.addEventListener('imis:navigate', go);
    return () => window.removeEventListener('imis:navigate', go);
  }, []);

  const renderContent = () => {
    // Module Tuyển dụng (bám code iMIS): 7 danh mục dùng chung
    const rcCatalog = CATALOG_MENU.find((m) => m.label === activeItem);
    if (rcCatalog) return <RcCatalogPage key={rcCatalog.type} type={rcCatalog.type} />;
    // Mỗi danh mục tuyển dụng là 1 màn riêng (định tuyến theo tên danh mục)
    const catalogDef = CATALOG_DEFS.find((d) => d.label === activeItem);
    if (catalogDef) {
      return <CatalogPage catalogKey={catalogDef.key} />;
    }
    // @an-giao-dien MÀN: Recruitment 2 (các màn ' · V2': Quản lý ứng viên, Yêu cầu tuyển dụng, Mẫu email, danh mục) — đã ẩn khỏi menu từ 16/11/2026, route vẫn giữ. Không đưa vào tài liệu.
    // Recruitment 2 (skin v2) — cùng bố cục module 1, giao diện style mới
    if (activeItem.endsWith(' · V2')) {
      const base = activeItem.slice(0, -' · V2'.length);
      if (base === 'Quản lý ứng viên') return <CandidatePage skin="v2" />;
      if (base === 'Yêu cầu tuyển dụng') return <RecruitmentRequestPage skin="v2" />;
      if (base === 'Mẫu email') return <EmailTemplatePage skin="v2" />;
      const catV2 = CATALOG_DEFS.find((d) => d.label === base);
      if (catV2) return <CatalogPage catalogKey={catV2.key} skin="v2" />;
    }

    // Các màn bổ sung của Project Management (khung trống, làm nội dung sau)
    // @an-giao-dien MÀN: Dòng tiền, Nhật ký dự án — có trên menu nhưng chỉ là khung trống (chưa có nội dung, chưa có chức năng).
    if (PM_PLACEHOLDER_SCREENS[activeItem]) return <PmPlaceholderPage key={activeItem} title={PM_PLACEHOLDER_SCREENS[activeItem]} />;

    switch (activeItem) {
      case 'Project Cockpit':
        return <PmoCockpitPage onNavigate={setActiveItem} />;
      case 'Portfolio khối':
        return <PmoPortfolioPage key="khoi" scope="khoi" onNavigate={setActiveItem} />;
      case 'Portfolio TCT':
        return <PmoPortfolioPage key="tct" scope="tct" onNavigate={setActiveItem} />;
      case 'Inbox phê duyệt':
        return <PmoInboxPage onNavigate={setActiveItem} />;
      case 'Khối P&L':
        return <PmoPnlPage onNavigate={setActiveItem} />;
      case 'Dự án PMO':
        return <PmoProjectPage onNavigate={setActiveItem} />;
      case 'Heatmap allocation':
        return <PmoAllocationPage onNavigate={setActiveItem} />;
      case 'Yêu cầu & điều chuyển':
        return <PmoResourceRequestPage onNavigate={setActiveItem} />;
      case 'Dự báo capacity':
        return <PmoCapacityPage onNavigate={setActiveItem} />;
      case 'Báo cáo dự án':
        return <PmoReportPage onNavigate={setActiveItem} />;
      case 'Trung tâm cảnh báo':
        return <PmoAlertPage onNavigate={setActiveItem} />;
      case 'Timesheet theo WP':
        return <PmoTimesheetPage onNavigate={setActiveItem} />;
      case 'Người dùng & role':
        return <PmoUserRolePage onNavigate={setActiveItem} />;
      case 'Trung tâm tích hợp':
        return <PmoIntegrationPage onNavigate={setActiveItem} />;
      case 'Rate card & overhead':
        return <PmoRateCardPage onNavigate={setActiveItem} />;
      case 'Cấu hình khối':
        return <PmoKhoiConfigPage onNavigate={setActiveItem} />;
      case 'Audit log':
        return <PmoAuditPage onNavigate={setActiveItem} />;
      case 'Overview':
        return <DashboardPage onNavigate={setActiveItem} />;
      // @an-giao-dien MÀN: Projects — đã ẩn khỏi menu Quản trị dự án & Tài chính (không có trong PM_VISIBLE_SCREENS), code vẫn giữ.
      case 'Projects':
        return <ProjectsPage />;
      case 'QLDA · Dự án':
        return <ProjectsModulePage />;
      case 'Dự án kinh doanh':
        return <BusinessProjectPage />;
      case 'PM · Tổng quan':
        return <OverviewPage />;
      case 'Công nợ phải thu':
        return <ReceivablePage />;
      case 'Công nợ phải trả':
        return <PayablePage />;
      case 'Quản lý hợp đồng':
        return <BizContractPage />;
      case 'Khế ước vay':
        return <LoanPage />;
      // iMIS Work — Quản lý công việc (thay Jira)
      case 'Work · Việc của tôi':
        return <WorkShell><MyWorkPage onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · Backlog':
        return <WorkShell><WorkBoardPage key="backlog" mode="backlog" onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · Board':
        return <WorkShell><WorkBoardPage key="board" mode="board" onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · Dự án & Board':
        return <WorkShell><WorkProjectsPage onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · Tìm kiếm issue':
        return <WorkShell><WorkSearchPage onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · Timesheet':
        return <WorkShell><WorkTimesheetPage onNavigate={setActiveItem} /></WorkShell>;
      case 'Work · So sánh Jira':
        return <WorkShell><WorkComparePage onNavigate={setActiveItem} /></WorkShell>;
      case 'Mục tiêu kinh doanh':
        return <BizTargetPage />;
      case 'CRM · Tổng quan':
        return <CrmDashboardPage onNavigate={setActiveItem} onOpenCustomer={openCrmCustomer} />;
      case 'Danh bạ khách hàng':
        return <CrmCustomersPage />;
      case 'Lịch ngoại giao':
        return <CrmCalendarPage onOpenCustomer={openCrmCustomer} />;
      case 'Nhắc việc':
        return <CrmRemindersPage onOpenCustomer={openCrmCustomer} />;
      case 'Sổ quà tặng':
        return <CrmGiftsPage onOpenCustomer={openCrmCustomer} />;
      case 'Phân quyền & nhật ký':
        return <CrmAdminPage />;
      case 'Báo cáo hiệu quả dự án':
        return <BizReportPage onNavigate={setActiveItem} />;
      case 'Báo cáo lãi lỗ':
        return <PnlPage />;
      case 'CP tài chính':
        return <FinCostPage />;
      // @an-giao-dien MÀN: Thông tin tài chính dự án, Kế hoạch thu chi, Toàn cảnh thu chi — đã ẩn khỏi menu Quản trị dự án & Tài chính (không có trong PM_VISIBLE_SCREENS), code vẫn giữ.
      case 'Thông tin tài chính dự án':
        return <ProjectFinancePage />;
      case 'Kế hoạch thu chi':
        return <RevenuePlanPage />;
      case 'Toàn cảnh thu chi':
        return <CompanyOverviewPage />;
      case 'Duyệt bảng lương khối':
        return <PayrollApprovalPage />;
      case 'Payroll':
        return <PayrollListPage onNavigate={setActiveItem} />;
      case 'Leaves':
        return <LeavesPage />;
      case 'Timesheet':
        return <TimesheetPage />;
      case 'Timesheet V2':
        return <TimesheetV2Page />;
      case 'Timesheet V3':
        return <TimesheetV3Page />;
      case 'Bảng công dự án':
      // @an-giao-dien MÀN: Timesheet Dự Án — không có trên menu, không có nút nào mở tới (route còn trong code).
      case 'Timesheet Dự Án':
        return <ProjectTimesheetPage />;
      case 'Duyệt Timesheet':
        return <TimesheetApprovalPage />;
      // @an-giao-dien MÀN: Chấm công — bỏ khỏi menu 24/12/2026, thay bằng Timesheet V3 › Tổng hợp công
      case 'Chấm công':
        return <AttendancePage />;
      case 'Overtime':
        // Menu Overtime thật trỏ /TotalRequests?group=3 ⇒ Quản lý Đơn từ mở sẵn nhóm Đơn làm thêm giờ
        return <RequestManagementPage key="ot" initialType="ot" />;
      case 'OT Staffing':
        return <OvertimeStaffingPage />;
      case 'Onsite':
        return <OnsitePage />;
      case 'Đơn OT & Onsite của tôi':
        return <MyRequestsPage />;
      case 'Báo cáo Onsite':
        return <OnsiteReportPage />;
      case 'Phép cá nhân':
        return <LeaveBalancesPage />;
      case 'Báo cáo nghỉ phép nhân sự':
      case 'Leaves Report':
        return <LeaveReportPage onNavigate={setActiveItem} />;
      case 'Request Management':
      case 'Quản lý Đơn từ':
        return <RequestManagementPage />;
      case 'System Configuration':
        return <SystemConfigurationPage />;
      case 'Bảng màu & Design system':
        return <DesignStudioPage />;
      case 'Sinh nhật nhân sự':
        return <BirthdayListPage />;
      case 'Welcome Onboard':
        return <WelcomeOnboardPage />;
      case 'Email tự động MarCom':
        return <MarcomEmailPage />;
      case 'Đánh giá định kỳ':
      // @an-giao-dien MÀN: Cảnh báo đánh giá định kỳ, Danh sách đánh giá — không có trên menu, không có nút nào mở tới (route còn trong code; menu chỉ có 'Đánh giá định kỳ').
      case 'Cảnh báo đánh giá định kỳ':
      case 'Danh sách đánh giá':
        return <PeriodicEvaluationPage />;
      case 'Employees':
        return <EmployeePage />;
      case 'Quá trình làm việc':
        return <WorkHistoryPage />;
      case 'Contracts':
        return <ContractsPage />;
      case 'Quy trình của tôi':
        return <MyProcessPage />;
      case 'Danh sách quy trình':
        return <ProcessPage />;
      // Ticket nội bộ
      case 'Ticket của tôi':
        return <MyTicketPage />;
      case 'Được giao cho tôi':
        return <AssignedTicketPage />;
      case 'Hàng đợi phòng ban':
        return <QueueTicketPage />;
      case 'Hộp thư Outlook (mô phỏng)':
        return <TicketMailboxPage />;
      case 'Báo cáo Ticket':
        return <TicketReportPage />;
      case 'Cấu hình Ticket':
        return <TicketConfigPage />;
      case 'Danh mục hợp đồng':
        return <ContractCatalogPage />;
      case 'Template hợp đồng':
        return <ContractTemplatePage />;
      case 'Thông tin người phụ thuộc':
        return <DependentPage />;
      case 'Yêu cầu tuyển dụng':
        return <RcRequestPage onNavigate={setActiveItem} />;
      case 'Quản lý ứng viên':
      // @an-giao-dien MÀN: Ứng viên, Chi tiết ứng viên (Giao diện mới) — không có trên menu, không có nút nào mở tới (route còn trong code).
      case 'Ứng viên':
        return <RcCandidatePage onNavigate={setActiveItem} />;
      case 'Chi tiết ứng viên (Giao diện mới)':
        return <CandidateDetailV2Page />;
      case 'Company':
        return <CompanyPage />;
      case 'Mẫu email':
        return <RcMailTemplatePage />;
      case 'Báo cáo theo khối':
        return <RcReportPage onNavigate={setActiveItem} />;
      case 'Dashboard team TA':
        return <RcTaDashboardPage />;
      // HCNS tiếp nhận "Gửi thông tin sang HCNS" từ popup Gửi mail của Tuyển dụng
      case 'Onboarding Request':
        return <OnboardingHandoffPage onNavigate={setActiveItem} />;
      case 'Thiết lập email Onboarding':
        return <OnbMailSettingsPage onNavigate={setActiveItem} />;
      // @an-giao-dien MÀN: mục menu không có route rơi vào đây — chỉ hiện chữ 'This section is currently under development' (chưa làm). Danh sách: AN-GIAO-DIEN.md mục 2.
      default:
        return (
          <div className="flex flex-col items-center justify-center h-full text-gray-500 space-y-4">
            <div className="text-4xl font-bold bg-gray-200/50 p-8 rounded-2xl border border-gray-300/50 text-gray-400">
              {activeItem}
            </div>
            <p className="text-lg">This section is currently under development.</p>
          </div>
        );
    }
  };

  if (!login) return <LoginPage onLogin={setLogin} />;
  const logout = () => {
    clearLogin();
    setLogin(null);
  };

  return (
    <LanguageProvider>
    <RcProvider>
    <CatalogProvider>
      <RecruitmentProvider>
        <CandidateProvider>
          <EmailProvider>
            <OnboardingProvider>
            <FinancePlanProvider>
              <BusinessProjectProvider>
                <BizTargetProvider>
                <ReceivableProvider>
                <OvertimeProvider>
                  <PayrollProvider>
                  <OnsiteProvider>
                    <PmoProvider>
                      <MarcomProvider>
                        <Layout activeItem={activeItem} onSelect={setActiveItem} user={login} onLogout={logout}>
                          {renderContent()}
                        </Layout>
                      </MarcomProvider>
                    </PmoProvider>
                  </OnsiteProvider>
                  </PayrollProvider>
                </OvertimeProvider>
                </ReceivableProvider>
                </BizTargetProvider>
              </BusinessProjectProvider>
            </FinancePlanProvider>
            </OnboardingProvider>
          </EmailProvider>
        </CandidateProvider>
      </RecruitmentProvider>
    </CatalogProvider>
    </RcProvider>
    </LanguageProvider>
  );
}
