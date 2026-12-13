package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "NguonThamKhao")
public class ReferenceSource {

    @Id
    @Column(name = "MaNguon")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaTinNhan", referencedColumnName = "MaTinNhan",
            foreignKey = @ForeignKey(name = "FK_references_source_messages"))
    Message message;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaDoan", referencedColumnName = "MaDoan",
            foreignKey = @ForeignKey(name = "FK_references_source_text_chunks"))
    TextChunk textChunk;

    @Column(name = "DiemLienQuan")
    Float relevanceScore;
}
