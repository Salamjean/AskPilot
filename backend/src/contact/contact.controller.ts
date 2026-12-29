import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SettingsService } from '../settings/settings.service.js';
import { ContactMessage } from './contact-message.entity.js';
import { ContactMessageDto } from './contact.dto.js';

/** Coordonnées et formulaire de la page de connexion, ouverts à tous. */
@Controller('contact')
export class ContactController {
  constructor(
    private readonly settings: SettingsService,
    @InjectRepository(ContactMessage) private readonly messages: Repository<ContactMessage>,
  ) {}

  @Get()
  async get() {
    const { contactEmail, contactPhone, contactPhone2 } = await this.settings.get();
    return { email: contactEmail, phone: contactPhone, phone2: contactPhone2 };
  }

  @Post()
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  async send(@Body() { name, replyTo, content }: ContactMessageDto): Promise<void> {
    await this.messages.insert({ name, replyTo, content });
  }
}
