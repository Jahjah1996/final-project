import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of } from 'rxjs';

import { ProfileComponent } from './profile.component';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

describe('ProfileComponent', () => {
  let component: ProfileComponent;
  let fixture: ComponentFixture<ProfileComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ProfileComponent],
      imports: [FormsModule, RouterTestingModule],
      providers: [
        {
          provide: ApiService,
          useValue: {
            getTaskerCategories: () => of([]),
            getMyTaskerProfile: () => of({ categories: [] }),
            updateMyTaskerProfile: () => of({ categories: [] })
          }
        },
        {
          provide: AuthService,
          useValue: {
            getUser: () => ({ full_name: 'Tasker User', email: 'tasker@example.com' }),
            getRole: () => 'TASKER'
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
