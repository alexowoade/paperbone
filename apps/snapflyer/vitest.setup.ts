// Mock browser APIs
global.window = window;

// Mock localStorage
const localStorageMock = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn()
};
global.localStorage = localStorageMock as unknown as Storage;

// Mock sessionStorage
const sessionStorageMock = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn()
};
global.sessionStorage = sessionStorageMock as unknown as Storage;

// Mock FileReader
global.FileReader = class {
  public readyState = 0;
  public result: string | ArrayBuffer | null = null;
  public onload: ((this: FileReader, ev: Event) => void) | null = null;
  public onerror: ((this: FileReader, ev: Event) => void) | null = null;

  public readAsDataURL(file: File): void {
    const reader = this;
    setTimeout(() => {
      reader.result = `data:image/jpeg;base64,${btoa('mock-image-data')}`;
      reader.onload?.({ type: 'load', target: reader } as any);
    }, 0);
  }
} as any;
