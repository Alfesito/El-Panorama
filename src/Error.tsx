type ErrorProps = {
  error: {
    description: string;
  };
};

export default function Error({ error }: ErrorProps) {
  return (
    <div id="error">
      <h3>ERROR!</h3>
      <h3>Se ha producido un error</h3>
      <p>Descripción del error: {error.description}</p>
    </div>
  );
}