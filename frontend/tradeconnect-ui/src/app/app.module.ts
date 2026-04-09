import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { HTTP_INTERCEPTORS, HttpClientModule } from '@angular/common/http';
import { DatePipe } from '@angular/common';

import { AppComponent } from './app.component';
import { AppRoutingModule } from './app-routing.module';

import { HomeComponent } from './pages/home/home.component';
import { ProfileComponent } from './pages/profile/profile.component';
import { ChatbotComponent } from './pages/chatbot/chatbot.component';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { PostJobComponent } from './pages/post-job/post-job.component';
import { ListToolComponent } from './pages/list-tool/list-tool.component';
import { JobDetailsComponent } from './pages/job-details/job-details.component';
import { ToolDetailsComponent } from './pages/tool-details/tool-details.component';
import { InboxComponent } from './pages/inbox/inbox.component';
import { ConversationComponent } from './pages/conversation/conversation.component';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';
import { AuthInterceptor } from './interceptors/auth.interceptor';
import { TaskersComponent } from './pages/taskers/taskers.component';
import { TaskerProfileComponent } from './pages/tasker-profile/tasker-profile.component';
import { MyJobsComponent } from './pages/my-jobs/my-jobs.component';
import { TermsComponent } from './pages/terms/terms.component';
import { PrivacyComponent } from './pages/privacy/privacy.component';
import { CookiesComponent } from './pages/cookies/cookies.component';
import { SupportComponent } from './pages/support/support.component';
import { SafetyComponent } from './pages/safety/safety.component';
import { FaqComponent } from './pages/faq/faq.component';
import { AdminComponent } from './pages/admin/admin.component';
import { ForgotPasswordComponent } from './pages/forgot-password/forgot-password.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';


@NgModule({
  declarations: [
    AppComponent,
    HomeComponent,
    ProfileComponent,
    ChatbotComponent,
    PostJobComponent,
    ListToolComponent,
    JobDetailsComponent,
    ToolDetailsComponent,
    InboxComponent,
    ConversationComponent,
    LoginComponent,
    RegisterComponent,
    TaskersComponent,
    TaskerProfileComponent,
    MyJobsComponent,
    TermsComponent,
    PrivacyComponent,
    CookiesComponent,
    SupportComponent,
    SafetyComponent,
    FaqComponent,
    AdminComponent,
    ForgotPasswordComponent,
    ResetPasswordComponent
  ],
  imports: [
    BrowserModule,
    HttpClientModule,
    AppRoutingModule,
    FormsModule,
    ReactiveFormsModule
  ],
  providers: [
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }
  ],
  bootstrap: [AppComponent]
})
export class AppModule {}
