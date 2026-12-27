import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BlogService } from '../../services/blog.service';
import { BlogListComponent } from './blog-list.component';

describe('BlogListComponent', () => {
  let component: BlogListComponent;
  let fixture: ComponentFixture<BlogListComponent>;

  beforeEach(async () => {
    // never fetch from Contentful in a test
    const blog = jasmine.createSpyObj('BlogService', ['getAllPosts']);
    blog.getAllPosts.and.resolveTo([]);

    await TestBed.configureTestingModule({
      imports: [BlogListComponent],
      providers: [provideRouter([]), { provide: BlogService, useValue: blog }],
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(BlogListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
