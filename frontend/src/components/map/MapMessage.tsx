export const MapMessage = ({ title, children }: { title: string; children: string }) => (
  <div className="grid h-full place-content-center gap-1 p-8 text-center">
    <p className="font-semibold">{title}</p>
    <p className="max-w-sm text-muted">{children}</p>
  </div>
);

export const MapLoadError = () => (
  <MapMessage title="The map could not load">
    You can still search for places. Check the browser key and its restrictions.
  </MapMessage>
);
