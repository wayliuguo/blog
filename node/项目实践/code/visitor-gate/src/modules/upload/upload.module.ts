import {
    BadRequestException,
    Controller,
    Injectable,
    Module,
    Post,
    UploadedFile,
    UseGuards,
    UseInterceptors
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { existsSync, mkdirSync } from 'fs'
import * as path from 'path'
import { AuthUser, AuthUserPayload } from '../../common/decorators/auth-user.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { Roles } from '../../common/decorators/roles.decorator'
import { RolesGuard } from '../auth/guards/roles.guard'

/**
 * 访客照片上传（multer）。
 * 安全要点（对照 show-track 的实践）：
 * - mimetype 是客户端可伪造的「廉价初筛」，权威校验读文件头魔术字节
 * - 落盘文件名用随机串 + 由校验结果推导的扩展名，不信任 originalname
 */
const MAGIC_HEADERS: Array<[string, Buffer]> = [
    ['jpg', Buffer.from([0xff, 0xd8, 0xff])],
    ['png', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
    ['gif', Buffer.from('GIF8')]
]

export function detectImageType(buffer: Buffer): string | null {
    for (const [ext, magic] of MAGIC_HEADERS) {
        if (buffer.subarray(0, magic.length).equals(magic)) return ext
    }
    return null
}

@Injectable()
export class UploadService {
    /** 落盘 + 返回相对路径（目录按 YYYY/MM 分层，避免单目录文件数爆炸） */
    saveLocal(buffer: Buffer, category: string): string {
        const ext = detectImageType(buffer)
        if (!ext) throw new BadRequestException('仅支持 jpg/png/gif 图片')
        const now = new Date()
        const relative = path.join(
            category,
            String(now.getFullYear()),
            String(now.getMonth() + 1),
            `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
        )
        const absolute = path.join(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', relative)
        mkdirSync(path.dirname(absolute), { recursive: true })
        require('fs').writeFileSync(absolute, buffer)
        return `/uploads/${relative.split(path.sep).join('/')}`
    }
}

@ApiTags('上传')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('upload')
export class UploadController {
    constructor(private readonly service: UploadService) {}

    /** 访客照片上传：员工/管理员都可传 */
    @Post('visitor-photo')
    @Roles('employee', 'admin')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
    uploadPhoto(@AuthUser() _user: AuthUserPayload, @UploadedFile() file?: Express.Multer.File) {
        if (!file) throw new BadRequestException('请选择上传文件')
        const url = this.service.saveLocal(file.buffer, 'visitor-photos')
        return { url }
    }
}

@Module({
    controllers: [UploadController],
    providers: [UploadService]
})
export class UploadModule {}
