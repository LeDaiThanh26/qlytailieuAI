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
@Table(name = "VaiTro")
public class Role {

    @Id
    @Column(name = "MaVaiTro")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @Column(name = "TenVaiTro", length = 50, unique = true, nullable = false)
    String name;

    @Column(name = "MoTa", length = 255)
    String description;

}
