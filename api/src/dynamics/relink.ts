import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { previousLinks } from './previous';

@Injectable()
export class PreviousLinker {
  constructor(private readonly prisma: PrismaService) {}

  async relink(patientId: string): Promise<number> {
    const studies = await this.prisma.study.findMany({
      where: { patientId },
      select: {
        id: true,
        number: true,
        studyDate: true,
        receivedAt: true,
        status: true,
        unreliable: true,
        analysisId: true,
        previousStudyId: true,
      },
    });
    const links = previousLinks(studies);
    let changed = 0;
    for (const s of studies) {
      const prev = links.get(s.id) ?? null;
      if (s.previousStudyId !== prev) {
        changed++;
        await this.prisma.study.update({ where: { id: s.id }, data: { previousStudyId: prev } });
      }
    }
    return changed;
  }

  async relinkAll(): Promise<number> {
    const patients = await this.prisma.patient.findMany({ select: { id: true } });
    let changed = 0;
    for (const p of patients) changed += await this.relink(p.id);
    return changed;
  }
}
