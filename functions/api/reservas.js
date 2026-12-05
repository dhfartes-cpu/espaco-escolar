const CHAVE_RESERVAS = 'elunari:espacos:reservas';
const SENHA_ADMIN = '9999';

export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);

    // Cabeçalhos de CORS
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsHeaders });
    }

    // Verifica se o KV está vinculado corretamente
    if (!env.ESPACOS_KV) {
        return new Response(
            JSON.stringify({ sucesso: false, erro: 'KV namespace ESPACOS_KV não está vinculado ao projeto no Cloudflare.' }),
            { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
    }

    try {
        // GET: Retorna todas as reservas públicas (sem o PIN)
        if (request.method === 'GET') {
            const dadosStr = await env.ESPACOS_KV.get(CHAVE_RESERVAS);
            const reservas = dadosStr ? JSON.parse(dadosStr) : [];
            const reservasPublicas = reservas.map(({ pin, ...resto }) => resto);
            return new Response(
                JSON.stringify({ sucesso: true, dados: reservasPublicas }),
                { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
            );
        }

        // POST: Cria novas reservas
        if (request.method === 'POST') {
            const body = await request.json();
            const { espaco, data, periodos, professor, pin } = body || {};

            if (!espaco || !data || !periodos || !Array.isArray(periodos) || periodos.length === 0 || !professor || !pin) {
                return new Response(
                    JSON.stringify({ sucesso: false, erro: 'Preencha todos os campos e selecione pelo menos um período.' }),
                    { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
                );
            }

            const dadosStr = await env.ESPACOS_KV.get(CHAVE_RESERVAS);
            const reservas = dadosStr ? JSON.parse(dadosStr) : [];

            for (const periodo of periodos) {
                const conflito = reservas.find(r => r.espaco === espaco && r.data === data && r.periodo === periodo);
                if (conflito) {
                    return new Response(
                        JSON.stringify({
                            sucesso: false,
                            erro: `O período "${periodo}" em ${espaco} já está reservado por ${conflito.professor}.`
                        }),
                        { status: 409, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
                    );
                }
            }

            const grupoId = Date.now().toString();
            const novasReservas = periodos.map(periodo => ({
                id: `${grupoId}-${Math.random().toString(36).substr(2, 5)}`,
                espaco,
                data,
                periodo,
                professor: professor.trim(),
                pin: pin.trim()
            }));

            reservas.push(...novasReservas);
            await env.ESPACOS_KV.put(CHAVE_RESERVAS, JSON.stringify(reservas));

            return new Response(
                JSON.stringify({ sucesso: true, mensagem: 'Espaço(s) reservado(s) com sucesso!' }),
                { status: 201, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
            );
        }

        // DELETE: Cancela uma reserva
        if (request.method === 'DELETE') {
            const body = await request.json();
            const { id, pin } = body || {};

            const dadosStr = await env.ESPACOS_KV.get(CHAVE_RESERVAS);
            const reservas = dadosStr ? JSON.parse(dadosStr) : [];
            const index = reservas.findIndex(r => r.id === id);

            if (index === -1) {
                return new Response(
                    JSON.stringify({ sucesso: false, erro: 'Reserva não encontrada.' }),
                    { status: 404, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
                );
            }

            if (reservas[index].pin !== pin.trim() && pin.trim() !== SENHA_ADMIN) {
                return new Response(
                    JSON.stringify({ sucesso: false, erro: 'PIN incorreto.' }),
                    { status: 403, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
                );
            }

            reservas.splice(index, 1);
            await env.ESPACOS_KV.put(CHAVE_RESERVAS, JSON.stringify(reservas));

            return new Response(
                JSON.stringify({ sucesso: true, mensagem: 'Reserva cancelada com sucesso!' }),
                { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
            );
        }

        return new Response(
            JSON.stringify({ sucesso: false, erro: 'Método não permitido' }),
            { status: 405, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );

    } catch (error) {
        return new Response(
            JSON.stringify({ sucesso: false, erro: 'Erro interno: ' + error.message }),
            { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
        );
    }
}
