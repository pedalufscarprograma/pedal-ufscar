import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import Select from 'react-select';

import countries from 'i18n-iso-countries';
import ptBR from 'i18n-iso-countries/langs/pt.json';

import { toast } from 'sonner';

import {
  AlertTriangle,
  Bike,
  Camera,
  Eye,
  EyeOff,
  FileText,
  User,
  UserPlus,
} from 'lucide-react';

import { api } from '../../api/api';

countries.registerLocale(ptBR);

const racialIdentityOptions = [
  'Amarelo',
  'Branco',
  'Indígena',
  'Pardo',
  'Preto',
  'Prefiro não responder',
];

const genderIdentityOptions = [
  'Feminino',
  'Masculino',
  'Não Binário',
  'Prefiro não responder',
];

const socialClassOptions = [
  'Classe A: mais de 15 salários mínimos',
  'Classe B: de 5 a 15 salários mínimos',
  'Classe C: de 3 a 5 salários mínimos',
  'Classe D: de 1 a 3 salários mínimos',
  'Classe E: até 1 salário mínimo',
  'Prefiro não responder',
];

const indigenousPeopleOptions: IndigenousPeopleOption[] = [
  'Aikanã',
  'Aikewara',
  'Akurio',
  'Amanayé',
  'Amanayé-Turiwara',
  'Anacé',
  'Apalaí',
  'Apiaká',
  'Apinajé',
  'Apurinã',
  'Aranã',
  'Arapaso',
  'Arara',
  'Arara do Rio Amônia',
  'Arara do Rio Branco',
  'Arara Shawãdawa',
  'Araweté',
  'Ashaninka',
  'Asurini do Tocantins',
  'Asurini do Xingu',
  'Atikum',
  'Avá-Canoeiro',
  'Aweti',
  'Bakairi',
  'Banawá',
  'Baniwa',
  'Bará',
  'Barasana',
  'Baré',
  'Borari',
  'Bororo',
  'Cinta Larga',
  'Deni',
  'Desana',
  'Fulni-ô',
  'Galibi Marworno',
  'Gavião',
  'Guajajara',
  'Guarani',
  'Guarani Kaiowá',
  'Guarani Mbya',
  'Guarani Ñandeva',
  'Huni Kuin',
  'Ianomâmi',
  'Ingarikó',
  'Jamamadi',
  'Javaé',
  'Jiripancó',
  'Juma',
  'Kaapor',
  'Kadiwéu',
  'Kaingang',
  'Kalabaça',
  'Kalankó',
  'Kalapalo',
  'Kamaiurá',
  'Kanamari',
  'Kantaruré',
  'Karajá',
  'Karapotó',
  'Karipuna',
  'Kariri-Xocó',
  'Karitiana',
  'Karuazu',
  'Kassupá',
  'Katukina',
  'Kaxarari',
  'Kaxinawá',
  'Kayapó',
  'Kimbres',
  'Kinikinau',
  'Kiriri',
  'Krahô',
  'Krenak',
  'Kubeo',
  'Kuikuro',
  'Kulina',
  'Kulina Pano',
  'Kuripako',
  'Makuxi',
  'Manchineri',
  'Marubo',
  'Matipu',
  'Matis',
  'Matsés',
  'Munduruku',
  'Mura',
  'Nambikwara',
  'Ofayé',
  'Pankará',
  'Pankararu',
  'Pataxó',
  'Pataxó Hã-Hã-Hãe',
  'Potiguara',
  'Rikbaktsa',
  'Sateré-Mawé',
  'Tapajó',
  'Tapeba',
  'Tapirapé',
  'Tariano',
  'Taurepang',
  'Tenharim',
  'Terena',
  'Ticuna',
  'Tremembé',
  'Truká',
  'Tukano',
  'Tupinambá',
  'Tupiniquim',
  'Tuxá',
  'Wai Wai',
  'Wajãpi',
  'Wapichana',
  'Warao',
  'Wari',
  'Wassu Cocal',
  'Xavante',
  'Xerente',
  'Xetá',
  'Xikrin',
  'Xokleng',
  'Yanomami',
  'Yawalapiti',
  'Yawanawá',
  'Ye’kwana',
  'Zo’é',
].map((name) => ({
  value: name,
  label: name,
}));

type DocumentType =
  | 'rg_cin'
  | 'ra_identidade_funcional'
  | 'atestado_matricula'
  | 'comprovante_endereco'
  | 'declaracao_residencia';

interface CountryOption {
  value: string;
  label: string;
  flagUrl: string;
  nationality: string;
}

interface IndigenousPeopleOption {
  value: string;
  label: string;
}

const nationalityMap: Record<string, string> = {
  BR: 'Brasileira',
  GW: 'Guineense',
  PT: 'Portuguesa',
  AO: 'Angolana',
  CV: 'Cabo-verdiana',
  MZ: 'Moçambicana',
  ST: 'São-tomense',
  TL: 'Timorense',
  AR: 'Argentina',
  CL: 'Chilena',
  UY: 'Uruguaia',
  PY: 'Paraguaia',
  BO: 'Boliviana',
  PE: 'Peruana',
  CO: 'Colombiana',
  VE: 'Venezuelana',
  US: 'Estadunidense',
  CA: 'Canadense',
  FR: 'Francesa',
  ES: 'Espanhola',
  IT: 'Italiana',
  DE: 'Alemã',
  GB: 'Britânica',
  CN: 'Chinesa',
  JP: 'Japonesa',
  IN: 'Indiana',
  NG: 'Nigeriana',
  SN: 'Senegalesa',
  GH: 'Ganesa',
  ZA: 'Sul-africana',
};

function getNationality(countryCode: string, countryName: string) {
  return nationalityMap[countryCode] || `Natural de ${countryName}`;
}

export default function PublicRegisterPage() {
  const [searchParams] = useSearchParams();

  const redirectTo =
    searchParams.get('redirect') || '/public/dashboard';

  const loginUrl = `/public/login?redirect=${encodeURIComponent(redirectTo)}`;

  const countryOptions: CountryOption[] = useMemo(() => {
    const names = countries.getNames('pt', {
      select: 'official',
    });

    return Object.entries(names).map(([code, name]) => ({
      value: code,
      label: String(name),
      flagUrl: `https://flagcdn.com/w40/${code.toLowerCase()}.png`,
      nationality: getNationality(code, String(name)),
    }));
  }, []);

  const [selectedCountry, setSelectedCountry] =
    useState<CountryOption | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const [cpf, setCpf] = useState('');
  const [rg, setRg] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [nationality, setNationality] = useState('');

  const [ufscarNumber, setUfscarNumber] = useState('');
  const [courseOrDepartment, setCourseOrDepartment] = useState('');
  const [address, setAddress] = useState('');

  const [racialIdentity, setRacialIdentity] = useState('');
  const [indigenousPeople, setIndigenousPeople] =
    useState<IndigenousPeopleOption | null>(null);
  const [genderIdentity, setGenderIdentity] = useState('');
  const [socialClass, setSocialClass] = useState('');

  const [userType, setUserType] = useState('student');

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');

  const [rgCinFile, setRgCinFile] = useState<File | null>(null);
  const [raFile, setRaFile] = useState<File | null>(null);
  const [enrollmentCertificateFile, setEnrollmentCertificateFile] =
    useState<File | null>(null);
  const [addressFile, setAddressFile] = useState<File | null>(null);
  const [residenceInOwnName, setResidenceInOwnName] = useState<'yes' | 'no'>(
    'yes',
  );
  const [residenceDeclarationFile, setResidenceDeclarationFile] =
    useState<File | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [registered, setRegistered] = useState(false);

  function handleCountryChange(country: CountryOption | null) {
    setSelectedCountry(country);

    if (!country) {
      setBirthPlace('');
      setNationality('');
      return;
    }

    setBirthPlace(country.label);
    setNationality(country.nationality);
  }

  function validateDocumentFile(file: File) {
    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/jpg',
    ];

    if (!allowedTypes.includes(file.type)) {
      toast.warning('Envie apenas PDF, JPG, JPEG ou PNG.');
      return false;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.warning('O arquivo deve ter no máximo 10 MB.');
      return false;
    }

    return true;
  }

  function handleDocumentSelected(
    event: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<File | null>>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!validateDocumentFile(file)) {
      event.target.value = '';
      return;
    }

    setter(file);
  }

  function handlePhotoSelected(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
    ];

    if (!allowedTypes.includes(file.type)) {
      toast.warning('Selecione uma imagem JPG, PNG ou WEBP.');
      event.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.warning('A foto deve ter no máximo 5 MB.');
      event.target.value = '';
      return;
    }

    setPhotoFile(file);

    const previewUrl = URL.createObjectURL(file);
    setPhotoPreview(previewUrl);
  }

  async function uploadUserDocument(
    userId: string,
    token: string,
    type: DocumentType,
    file: File,
  ) {
    const formData = new FormData();

    formData.append('type', type);
    formData.append('file', file);

    await api.post(`/users/${userId}/documents`, formData, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'multipart/form-data',
      },
    });
  }

  async function uploadProfilePhoto(
    userId: string,
    token: string,
    file: File,
  ) {
    const formData = new FormData();

    formData.append('file', file);

    return api.patch(
      `/users/${userId}/photo`,
      formData,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
  }

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();

    if (!birthPlace || !nationality) {
      toast.warning('Selecione o país de naturalidade.');
      return;
    }

    if (racialIdentity === 'Indígena' && !indigenousPeople) {
      toast.warning('Selecione o povo indígena ao qual pertence.');
      return;
    }

    if (password.length < 6) {
      toast.warning('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      toast.warning('As senhas não coincidem.');
      return;
    }

    if (!rgCinFile) {
      toast.warning('Envie o RG, CIN, CRNM.');
      return;
    }

    if (!raFile) {
      toast.warning('Envie o RA ou Identidade Funcional.');
      return;
    }

    if (userType === 'student' && !enrollmentCertificateFile) {
      toast.warning('Envie o atestado de matrícula.');
      return;
    }

    if (!addressFile) {
      toast.warning('Envie o comprovante de endereço.');
      return;
    }

    if (residenceInOwnName === 'no' && !residenceDeclarationFile) {
      toast.warning(
        'Envie a declaração de residência escrita de próprio punho e assinada pelo titular do comprovante.',
      );
      return;
    }

    try {
      setLoading(true);

      const response = await api.post('/auth/register', {
        fullName,
        email,
        phone,
        cpf,
        rg: rg || undefined,
        birthDate,
        birthPlace,
        nationality,
        ufscarNumber,
        courseOrDepartment,
        address,
        residenceProofInOwnName: residenceInOwnName === 'yes',
        racialIdentity,
        indigenousPeople:
          racialIdentity === 'Indígena'
            ? indigenousPeople?.value
            : undefined,
        genderIdentity,
        socialClass,
        userType,
        password,
      });

      const userId =
        response.data?.user?.id ||
        response.data?.id;

      const token =
        response.data?.accessToken ||
        response.data?.token;

      if (!userId || !token) {
        toast.warning(
          'Cadastro criado, mas o backend precisa retornar user.id e accessToken para enviar os documentos automaticamente.',
        );

        setRegistered(true);
        return;
      }

      if (photoFile) {
        await uploadProfilePhoto(
          userId,
          token,
          photoFile,
        );
      }

      await uploadUserDocument(userId, token, 'rg_cin', rgCinFile);
      await uploadUserDocument(
        userId,
        token,
        'ra_identidade_funcional',
        raFile,
      );

      if (userType === 'student' && enrollmentCertificateFile) {
        await uploadUserDocument(
          userId,
          token,
          'atestado_matricula',
          enrollmentCertificateFile,
        );
      }

      await uploadUserDocument(
        userId,
        token,
        'comprovante_endereco',
        addressFile,
      );

      if (residenceInOwnName === 'no' && residenceDeclarationFile) {
        await uploadUserDocument(
          userId,
          token,
          'declaracao_residencia',
          residenceDeclarationFile,
        );
      }

      setRegistered(true);

      toast.success('Cadastro e documentos enviados com sucesso!');
    } catch (error: any) {
      toast.error(
        error?.response?.data?.message ||
          'Erro ao realizar cadastro.',
      );
    } finally {
      setLoading(false);
    }
  }

  if (registered) {
    return (
      <div className="min-h-screen bg-slate-100 px-4 py-8">
        <div className="mx-auto max-w-md rounded-3xl bg-white p-6 text-center shadow-lg shadow-slate-200/60">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-green-600 text-white">
            <UserPlus size={32} />
          </div>

          <h1 className="mt-5 text-2xl font-black text-slate-900">
            Cadastro enviado!
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            Seu cadastro e documentos foram recebidos e estão aguardando aprovação da equipe responsável.
          </p>

          <a
            href={loginUrl}
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-3 font-black text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-700"
          >
            Ir para login
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-100 px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-indigo-600 text-white shadow-lg shadow-indigo-950/20">
            <Bike size={34} />
          </div>

          <h1 className="mt-4 text-3xl font-black text-slate-900">
            PEDAL-UFSCar
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Cadastre-se para solicitar empréstimo de bicicletas.
          </p>
        </div>

        <form
          onSubmit={handleRegister}
          className="w-full overflow-hidden rounded-3xl bg-white p-5 sm:p-6 shadow-lg shadow-slate-200/60"
        >
          <div className="grid min-w-0 gap-4">
            <div className="flex flex-col items-center gap-3">
              <div className="h-28 w-28 overflow-hidden rounded-full border-4 border-slate-200 bg-slate-100">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Foto de perfil"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <User size={40} />
                  </div>
                )}
              </div>

              <label className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-700">
                <div className="flex items-center gap-2">
                  <Camera size={16} />
                  Escolher foto
                </div>

                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelected}
                  className="hidden"
                />
              </label>
            </div>

            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nome completo *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Telefone *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="CPF *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input value={rg} onChange={(e) => setRg(e.target.value)} placeholder="RG" className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <label className="flex flex-col gap-2">
              <span className="text-sm font-bold text-slate-600">
                Data de nascimento *
              </span>

              <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
            </label>

            <div className="grid gap-2">
              <label className="text-sm font-bold text-slate-600">
                País de naturalidade *
              </label>

              <Select
                value={selectedCountry}
                onChange={(option) =>
                  handleCountryChange(option as CountryOption | null)
                }
                options={countryOptions}
                placeholder="Digite ou selecione o país"
                isClearable
                formatOptionLabel={(country) => (
                  <div className="flex items-center gap-2">
                    <img
                      src={country.flagUrl}
                      alt={country.label}
                      className="h-4 w-6 rounded-sm object-cover"
                    />
                    <span>{country.label}</span>
                  </div>
                )}
                noOptionsMessage={() => 'Nenhum país encontrado'}
                styles={{
                  control: (base) => ({
                    ...base,
                    minHeight: 48,
                    borderRadius: 12,
                    borderColor: '#e2e8f0',
                    boxShadow: 'none',
                    fontSize: 14,
                  }),
                  menu: (base) => ({
                    ...base,
                    zIndex: 50,
                  }),
                }}
              />
            </div>

            <input
              value={nationality}
              readOnly
              placeholder="Nacionalidade será preenchida automaticamente *"
              required
              className="h-12 rounded-xl border border-slate-200 bg-slate-100 px-4 text-sm font-semibold text-slate-600 outline-none"
            />

            <select
              value={userType}
              onChange={(e) => {
                setUserType(e.target.value);
                if (e.target.value !== 'student') {
                  setEnrollmentCertificateFile(null);
                }
              }}
              required
              className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            >
              <option value="student">Discente</option>
              <option value="teacher">Docente</option>
              <option value="staff">Servidor</option>
              <option value="outsourced_worker">Terceirizado</option>
            </select>

            <input value={ufscarNumber} onChange={(e) => setUfscarNumber(e.target.value)} placeholder="RA / Matrícula / Nº UFSCar *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input value={courseOrDepartment} onChange={(e) => setCourseOrDepartment(e.target.value)} placeholder="Curso ou departamento *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Endereço / Moradia / Campus *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-black text-slate-700">
                <FileText size={18} />
                Documentos obrigatórios
              </div>

              <div className="grid min-w-0 gap-3">
                <label className="grid min-w-0 gap-1">
                  <span className="text-xs font-bold text-slate-600">
                    RG, CIN, CRNM *
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/jpg"
                    onChange={(e) => handleDocumentSelected(e, setRgCinFile)}
                    required
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                  {rgCinFile && (
                    <span className="text-xs text-green-700">
                      Arquivo selecionado: {rgCinFile.name}
                    </span>
                  )}
                </label>

                <label className="grid min-w-0 gap-1">
                  <span className="text-xs font-bold text-slate-600">
                    RA ou Identidade Funcional *
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/jpg"
                    onChange={(e) => handleDocumentSelected(e, setRaFile)}
                    required
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                  {raFile && (
                    <span className="text-xs text-green-700">
                      Arquivo selecionado: {raFile.name}
                    </span>
                  )}
                </label>

                {userType === 'student' && (
                  <label className="grid min-w-0 gap-1 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                    <span className="text-xs font-bold text-indigo-900">
                      Atestado de Matrícula (obrigatório para discentes) *
                    </span>
                    <span className="text-[11px] leading-relaxed text-indigo-700">
                      O RA identifica o estudante, enquanto o atestado comprova sua matrícula ativa. Formatos aceitos: PDF, JPG, JPEG ou PNG.
                    </span>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/jpg"
                      onChange={(e) =>
                        handleDocumentSelected(e, setEnrollmentCertificateFile)
                      }
                      required
                      className="mt-1 w-full min-w-0 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                    />
                    {enrollmentCertificateFile && (
                      <span className="text-xs font-semibold text-green-700">
                        Arquivo selecionado: {enrollmentCertificateFile.name}
                      </span>
                    )}
                  </label>
                )}

                <label className="grid min-w-0 gap-1">
                  <span className="text-xs font-bold text-slate-600">
                    Comprovante de endereço do último mês *
                  </span>
                  <input
                    type="file"
                    accept=".pdf,image/jpeg,image/png,image/jpg"
                    onChange={(e) => handleDocumentSelected(e, setAddressFile)}
                    required
                    className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                  {addressFile && (
                    <span className="text-xs text-green-700">
                      Arquivo selecionado: {addressFile.name}
                    </span>
                  )}
                </label>

                <div className="mt-1 grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-white p-3">
                  <span className="text-xs font-bold text-slate-700">
                    O comprovante de residência está em seu nome? *
                  </span>

                  <div className="flex items-center gap-6">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="residenceInOwnName"
                        value="yes"
                        checked={residenceInOwnName === 'yes'}
                        onChange={() => {
                          setResidenceInOwnName('yes');
                          setResidenceDeclarationFile(null);
                        }}
                        className="h-4 w-4 text-indigo-600"
                      />
                      Sim
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="residenceInOwnName"
                        value="no"
                        checked={residenceInOwnName === 'no'}
                        onChange={() => setResidenceInOwnName('no')}
                        className="h-4 w-4 text-indigo-600"
                      />
                      Não
                    </label>
                  </div>

                  {residenceInOwnName === 'no' && (
                    <div className="mt-2 grid min-w-0 gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <div className="flex items-start gap-2 text-xs font-bold text-amber-900">
                        <AlertTriangle
                          size={16}
                          className="mt-0.5 shrink-0 text-amber-600"
                        />
                        <span>
                          Declaração adicional obrigatória: como o comprovante não está em seu nome, anexe uma Declaração de Residência que atenda a todos os itens abaixo:
                        </span>
                      </div>

                      <ol className="ml-5 list-decimal space-y-1 text-[11px] leading-relaxed text-amber-900">
                        <li>
                          Ser escrita de próprio punho pela pessoa cujo nome aparece no comprovante.
                        </li>
                        <li>
                          Confirmar que você reside no endereço informado.
                        </li>
                        <li>
                          Conter o nome completo do titular do comprovante.
                        </li>
                        <li>
                          Conter o seu nome completo (pessoa que está solicitando o cadastro).
                        </li>
                        <li>
                          Conter o endereço completo da residência.
                        </li>
                        <li>
                          Conter data e assinatura do declarante.
                        </li>
                      </ol>

                      <label className="mt-1 grid min-w-0 gap-1">
                        <span className="text-xs font-bold text-amber-950">
                          Declaração de Residência assinada (PDF, JPG, JPEG ou PNG) *
                        </span>
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png,image/jpg"
                          onChange={(e) =>
                            handleDocumentSelected(
                              e,
                              setResidenceDeclarationFile,
                            )
                          }
                          required
                          className="w-full min-w-0 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
                        />
                        {residenceDeclarationFile && (
                          <span className="text-xs font-semibold text-green-700">
                            Arquivo selecionado: {residenceDeclarationFile.name}
                          </span>
                        )}
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <select
              value={racialIdentity}
              onChange={(e) => {
                setRacialIdentity(e.target.value);

                if (e.target.value !== 'Indígena') {
                  setIndigenousPeople(null);
                }
              }}
              required
              className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            >
              <option value="">Auto identificação racial *</option>
              {racialIdentityOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>

            {racialIdentity === 'Indígena' && (
              <div className="grid gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <label className="text-sm font-bold text-emerald-900">
                  Qual povo indígena você pertence? *
                </label>

                <Select
                  value={indigenousPeople}
                  onChange={(option) =>
                    setIndigenousPeople(option as IndigenousPeopleOption | null)
                  }
                  options={indigenousPeopleOptions}
                  placeholder="Digite ou selecione o povo indígena"
                  isClearable
                  noOptionsMessage={() => 'Nenhum povo encontrado'}
                  styles={{
                    control: (base) => ({
                      ...base,
                      minHeight: 48,
                      borderRadius: 12,
                      borderColor: '#a7f3d0',
                      boxShadow: 'none',
                      fontSize: 14,
                    }),
                    menu: (base) => ({
                      ...base,
                      zIndex: 50,
                    }),
                  }}
                />

                <p className="text-xs font-semibold text-emerald-800">
                  Comece a digitar para encontrar mais rápido.
                </p>
              </div>
            )}

            <select value={genderIdentity} onChange={(e) => setGenderIdentity(e.target.value)} required className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100">
              <option value="">Auto identificação de gênero *</option>
              {genderIdentityOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>

            <select value={socialClass} onChange={(e) => setSocialClass(e.target.value)} required className="h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100">
              <option value="">Classe social *</option>
              {socialClassOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>

            <p className="text-xs font-semibold text-slate-500">
              OBS: Considera o salário mínimo 2026 = R$ 1.621,00.
            </p>

            <div className="relative">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Senha *" required className="h-12 w-full rounded-xl border border-slate-200 px-4 pr-12 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />

              <button type="button" onClick={() => setShowPassword((current) => !current)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>

            <input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirmar senha *" required className="h-12 rounded-xl border border-slate-200 px-4 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
          </div>

          <button type="submit" disabled={loading} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-black text-white shadow-lg shadow-indigo-950/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
            <UserPlus size={18} />
            {loading ? 'Enviando...' : 'Criar cadastro'}
          </button>

          <p className="mt-5 text-center text-sm text-slate-500">
            Já tem cadastro?{' '}
            <a href={loginUrl} className="font-bold text-blue-600 hover:text-blue-700">
              Entrar
            </a>
          </p>
        </form>
      </div>
    </div>
  );
}
