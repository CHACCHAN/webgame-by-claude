import { generators, type Field } from './weatherFields';

const scope = self as unknown as {
  onmessage: (e: MessageEvent<Field[]>) => void;
  postMessage(message: { field: Field; data: Uint8Array }, transfer: Transferable[]): void;
};

scope.onmessage = (event) => {
  for (const field of event.data) {
    const data = generators[field]();
    scope.postMessage({ field, data }, [data.buffer]);
  }
};
