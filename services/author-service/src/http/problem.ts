import type { FastifyReply } from 'fastify';

const TITLES: Record<number, string> = {
  400: 'Requisição inválida',
  401: 'Não autenticado',
  403: 'Acesso negado',
  404: 'Recurso não encontrado',
  409: 'Conflito de dados',
  422: 'Erro de validação',
  500: 'Erro interno',
};

export function sendProblem(
  reply: FastifyReply,
  status: number,
  detail: string,
  errors?: Record<string, string[]>,
): FastifyReply {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      type: `https://httpstatuses.com/${status}`,
      title: TITLES[status] ?? 'Erro na requisição',
      status,
      detail,
      ...(errors && Object.keys(errors).length > 0 ? { errors } : {}),
    });
}
