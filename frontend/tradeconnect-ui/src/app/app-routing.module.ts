import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { HomeComponent } from './pages/home/home.component';
import { ProfileComponent } from './pages/profile/profile.component';
import { ChatbotComponent } from './pages/chatbot/chatbot.component';
import { PostJobComponent } from './pages/post-job/post-job.component';
import { ListToolComponent } from './pages/list-tool/list-tool.component';
import { JobDetailsComponent } from './pages/job-details/job-details.component';
import { ToolDetailsComponent } from './pages/tool-details/tool-details.component';
import { InboxComponent } from './pages/inbox/inbox.component';
import { ConversationComponent } from './pages/conversation/conversation.component';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';
import { TaskersComponent } from './pages/taskers/taskers.component';
import { TaskerProfileComponent } from './pages/tasker-profile/tasker-profile.component';
import { MyJobsComponent } from './pages/my-jobs/my-jobs.component';
import { AuthGuard } from './guards/auth.guard';
import { TaskerGuard } from './guards/tasker.guard';
import { CustomerGuard } from './guards/customer.guard';
import { TermsComponent } from './pages/terms/terms.component';
import { PrivacyComponent } from './pages/privacy/privacy.component';
import { CookiesComponent } from './pages/cookies/cookies.component';
import { SupportComponent } from './pages/support/support.component';
import { SafetyComponent } from './pages/safety/safety.component';
import { FaqComponent } from './pages/faq/faq.component';
import { AdminComponent } from './pages/admin/admin.component';
import { ForgotPasswordComponent } from './pages/forgot-password/forgot-password.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';

const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'marketplace', loadChildren: () => import('./pages/marketplace/marketplace.module').then(m => m.MarketplaceModule), canActivate: [AuthGuard, TaskerGuard] },
  { path: 'profile', component: ProfileComponent, canActivate: [AuthGuard] },
  { path: 'chatbot', component: ChatbotComponent, canActivate: [AuthGuard] },
  { path: 'post-job', component: PostJobComponent, canActivate: [AuthGuard, CustomerGuard] },
  { path: 'my-jobs', component: MyJobsComponent, canActivate: [AuthGuard, CustomerGuard] },
  { path: 'list-tool', component: ListToolComponent, canActivate: [AuthGuard, TaskerGuard] },
  { path: 'jobs/:id', component: JobDetailsComponent, canActivate: [AuthGuard] },
  { path: 'tools/:id', component: ToolDetailsComponent, canActivate: [AuthGuard, TaskerGuard] },
  { path: 'inbox', component: InboxComponent, canActivate: [AuthGuard] },
  { path: 'conversation/:id', component: ConversationComponent, canActivate: [AuthGuard] },
  { path: 'taskers', component: TaskersComponent, canActivate: [AuthGuard] },
  { path: 'taskers/:id', component: TaskerProfileComponent, canActivate: [AuthGuard] },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'forgot-password', component: ForgotPasswordComponent },
  { path: 'reset-password', component: ResetPasswordComponent },
  { path: 'terms', component: TermsComponent },
  { path: 'privacy', component: PrivacyComponent },
  { path: 'cookies', component: CookiesComponent },
  { path: 'support', component: SupportComponent },
  { path: 'safety', component: SafetyComponent },
  { path: 'faq', component: FaqComponent },
  { path: 'admin', component: AdminComponent, canActivate: [AuthGuard] },
  { path: '**', redirectTo: '' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, {
    anchorScrolling: 'enabled',
    scrollPositionRestoration: 'enabled',
    scrollOffset: [0, 88]
  })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
