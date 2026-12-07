import { registerWebModule, NativeModule } from 'expo';

import { DiveComputerModuleEvents } from './DiveComputer.types';

// Bluetooth dive computers are not available on the web.
class DiveComputerModule extends NativeModule<DiveComputerModuleEvents> {
  identify(): string | null {
    return null;
  }
  startDiagnostics() {
    return null;
  }
  appendLog() {}
  readLog(): string | null {
    return null;
  }
}

export default registerWebModule(DiveComputerModule, 'DiveComputerModule');
