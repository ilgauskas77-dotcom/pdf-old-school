interface CfPagesContext {
  env: {
    GEMINI_API_KEY?: string;
  };
}

export const onRequestGet = async (context: CfPagesContext): Promise<Response> => {
  return new Response(
    JSON.stringify({
      ok: true,
      aiConfigured: Boolean(context.env.GEMINI_API_KEY?.trim()),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
};
