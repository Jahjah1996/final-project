import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { of } from 'rxjs';

import { ListToolComponent } from './list-tool.component';
import { ApiService } from '../../services/api.service';

describe('ListToolComponent', () => {
  let component: ListToolComponent;
  let fixture: ComponentFixture<ListToolComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ListToolComponent],
      imports: [FormsModule, RouterTestingModule],
      providers: [
        {
          provide: ApiService,
          useValue: {
            addTool: () => of({})
          }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(ListToolComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
