import {
    ConnectedSocket,
    MessageBody,
    OnGatewayConnection,
    OnGatewayInit,
    SubscribeMessage,
    WebSocketGateway,
    WebSocketServer,
    WsException,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { DefaultEventsMap, Server, Socket } from 'socket.io';
import { UserRole } from '../../../generated/prisma/client';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { presentOrder } from './helper';

type PresentedOrder = ReturnType<typeof presentOrder>;

type SocketData = {
    user: AuthUser;
};

type AuthenticatedSocket = Socket<
    DefaultEventsMap,
    DefaultEventsMap,
    DefaultEventsMap,
    SocketData
>;

export function userRoom(userId: number) {
    return `user:${userId}`;
}

export function orderRoom(orderId: number) {
    return `order:${orderId}`;
}

export function shopRoom(shopId: number) {
    return `shop:${shopId}`;
}

@WebSocketGateway({
    namespace: '/orders',
    cors: {
        origin: true,
        credentials: true,
    },
})
export class OrderGateway implements OnGatewayInit, OnGatewayConnection {
    @WebSocketServer()
    private server!: Server;

    constructor(
        private readonly jwt: JwtService,
        private readonly prisma: PrismaService,
    ) { }

    afterInit(server: Server) {
        server.use(async (socket: AuthenticatedSocket, next) => {
            try {
                socket.data.user = await this.authenticateSocket(socket);
                next();
            } catch {
                next(new Error('Unauthorized'));
            }
        });
    }

    async handleConnection(client: AuthenticatedSocket) {
        const user = client.data.user;
        if (!user) {
            client.disconnect();
            return;
        }
        await client.join(userRoom(user.id));
    }

    @SubscribeMessage('order:subscribe')
    async subscribeToOrder(
        @ConnectedSocket() client: AuthenticatedSocket,
        @MessageBody() payload: { orderId?: unknown },
    ) {
        const orderId = Number(payload?.orderId);
        if (!Number.isInteger(orderId) || orderId <= 0) {
            throw new WsException('Valid orderId is required');
        }

        const order = await this.findAccessibleOrder(orderId, client.data.user);
        if (!order) {
            throw new WsException('Order not found');
        }

        await client.join(orderRoom(order.id));
        return {
            ok: true,
            orderId: order.id,
            status: order.status,
        };
    }

    @SubscribeMessage('order:unsubscribe')
    async unsubscribeFromOrder(
        @ConnectedSocket() client: AuthenticatedSocket,
        @MessageBody() payload: { orderId?: unknown },
    ) {
        const orderId = Number(payload?.orderId);
        if (!Number.isInteger(orderId) || orderId <= 0) {
            return { ok: false };
        }
        await client.leave(orderRoom(orderId));
        return { ok: true, orderId };
    }

    emitOrderUpdated(order: PresentedOrder) {
        let broadcast = this.server
            .to(orderRoom(order.id))
            .to(shopRoom(order.shopId));

        if (order.userId) {
            broadcast = broadcast.to(userRoom(order.userId));
        }

        broadcast.emit('order:status_updated', {
            orderId: order.id,
            shopId: order.shopId,
            status: order.status,
            deliveryFee: order.deliveryFee,
            total: order.total,
            updatedAt: order.updatedAt,
        });
    }

    private async authenticateSocket(
        socket: AuthenticatedSocket,
    ): Promise<AuthUser> {
        const token = this.extractToken(socket);
        if (!token) {
            throw new Error('Missing token');
        }

        const payload = await this.jwt.verifyAsync<{
            sub?: unknown;
            type?: unknown;
        }>(token);

        if (
            payload.type !== 'access' ||
            typeof payload.sub !== 'number' ||
            !Number.isInteger(payload.sub)
        ) {
            throw new Error('Invalid token payload');
        }

        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            select: { id: true, username: true, role: true, isActive: true },
        });

        if (!user || !user.isActive) {
            throw new Error('Account unavailable');
        }

        return { id: user.id, username: user.username, role: user.role };
    }

    private extractToken(socket: AuthenticatedSocket): string | null {
        const authToken = socket.handshake.auth?.token;
        if (typeof authToken === 'string' && authToken.trim()) {
            return authToken.replace(/^Bearer\s+/i, '').trim();
        }

        const header = socket.handshake.headers.authorization;
        if (typeof header === 'string' && header.startsWith('Bearer ')) {
            return header.slice(7).trim();
        }

        return null;
    }

    private findAccessibleOrder(orderId: number, user: AuthUser) {
        return this.prisma.order.findFirst({
            where: {
                id: orderId,
                AND: [this.accessibleOrderWhere(user)],
            },
            select: { id: true, status: true },
        });
    }

    private accessibleOrderWhere(user: AuthUser) {
        if (user.role === UserRole.SUPER_ADMIN) return {};
        if (user.role === UserRole.ADMIN) {
            return { OR: [{ userId: user.id }, { shop: { ownerId: user.id } }] };
        }
        return { userId: user.id };
    }
}